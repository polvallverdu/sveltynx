package dev.sveltynx.contacts

import android.Manifest
import android.content.ContentProviderOperation
import android.content.ContentUris
import android.content.ContentValues
import android.content.Intent
import android.database.ContentObserver
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds.Email
import android.provider.ContactsContract.CommonDataKinds.Event
import android.provider.ContactsContract.CommonDataKinds.Im
import android.provider.ContactsContract.CommonDataKinds.Nickname
import android.provider.ContactsContract.CommonDataKinds.Note
import android.provider.ContactsContract.CommonDataKinds.Organization
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.ContactsContract.CommonDataKinds.Photo
import android.provider.ContactsContract.CommonDataKinds.Relation
import android.provider.ContactsContract.CommonDataKinds.StructuredName
import android.provider.ContactsContract.CommonDataKinds.StructuredPostal
import android.provider.ContactsContract.CommonDataKinds.Website
import android.provider.ContactsContract.Contacts
import android.provider.ContactsContract.Data
import android.provider.ContactsContract.RawContacts
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import java.io.ByteArrayOutputStream
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val READ = Manifest.permission.READ_CONTACTS
private const val WRITE = Manifest.permission.WRITE_CONTACTS
private const val CUSTOM = 0
private const val EVENT_NAME = "onContactsChange"

/** What a contact has in lists: its place in JavaScript, in the phone's data, and the names of the types it has. */
private class Kind(
	val key: String,
	val mime: String,
	/** What the first column is called in JavaScript. */
	val data: String,
	val types: Map<String, Int>,
	/** More names that are read as a type, besides those of `types`. */
	val aliases: Map<String, Int> = emptyMap(),
)

private val PHONE = Kind(
	"phoneNumbers", Phone.CONTENT_ITEM_TYPE, "number",
	mapOf(
		"home" to Phone.TYPE_HOME, "mobile" to Phone.TYPE_MOBILE, "work" to Phone.TYPE_WORK,
		"faxWork" to Phone.TYPE_FAX_WORK, "faxHome" to Phone.TYPE_FAX_HOME, "pager" to Phone.TYPE_PAGER,
		"callback" to Phone.TYPE_CALLBACK, "car" to Phone.TYPE_CAR, "companyMain" to Phone.TYPE_COMPANY_MAIN,
		"isdn" to Phone.TYPE_ISDN, "main" to Phone.TYPE_MAIN, "otherFax" to Phone.TYPE_OTHER_FAX,
		"radio" to Phone.TYPE_RADIO, "telex" to Phone.TYPE_TELEX, "ttyTdd" to Phone.TYPE_TTY_TDD,
		"workMobile" to Phone.TYPE_WORK_MOBILE, "workPager" to Phone.TYPE_WORK_PAGER,
		"assistant" to Phone.TYPE_ASSISTANT, "mms" to Phone.TYPE_MMS, "other" to Phone.TYPE_OTHER,
	),
)

private val EMAIL = Kind(
	"emails", Email.CONTENT_ITEM_TYPE, "email",
	mapOf("home" to Email.TYPE_HOME, "work" to Email.TYPE_WORK, "mobile" to Email.TYPE_MOBILE, "other" to Email.TYPE_OTHER),
)

private val ADDRESS = Kind(
	"addresses", StructuredPostal.CONTENT_ITEM_TYPE, "formattedAddress",
	mapOf("home" to StructuredPostal.TYPE_HOME, "work" to StructuredPostal.TYPE_WORK, "other" to StructuredPostal.TYPE_OTHER),
)

@Suppress("DEPRECATION")
private val IM = Kind(
	"instantMessageAddresses", Im.CONTENT_ITEM_TYPE, "username",
	mapOf("home" to Im.TYPE_HOME, "work" to Im.TYPE_WORK, "other" to Im.TYPE_OTHER),
)

private val URL = Kind(
	"urlAddresses", Website.CONTENT_ITEM_TYPE, "url",
	mapOf(
		"homepage" to Website.TYPE_HOMEPAGE, "blog" to Website.TYPE_BLOG, "profile" to Website.TYPE_PROFILE,
		"home" to Website.TYPE_HOME, "work" to Website.TYPE_WORK, "ftp" to Website.TYPE_FTP, "other" to Website.TYPE_OTHER,
	),
)

private val RELATIONSHIP = Kind(
	"relationships", Relation.CONTENT_ITEM_TYPE, "name",
	mapOf(
		"assistant" to Relation.TYPE_ASSISTANT, "brother" to Relation.TYPE_BROTHER, "child" to Relation.TYPE_CHILD,
		"domesticPartner" to Relation.TYPE_DOMESTIC_PARTNER, "father" to Relation.TYPE_FATHER,
		"friend" to Relation.TYPE_FRIEND, "manager" to Relation.TYPE_MANAGER, "mother" to Relation.TYPE_MOTHER,
		"parent" to Relation.TYPE_PARENT, "partner" to Relation.TYPE_PARTNER, "referredBy" to Relation.TYPE_REFERRED_BY,
		"relative" to Relation.TYPE_RELATIVE, "sister" to Relation.TYPE_SISTER, "spouse" to Relation.TYPE_SPOUSE,
	),
)

private val DATE = Kind(
	"dates", Event.CONTENT_ITEM_TYPE, "date",
	mapOf("anniversary" to Event.TYPE_ANNIVERSARY, "birthday" to Event.TYPE_BIRTHDAY, "other" to Event.TYPE_OTHER),
)

/** "nickname" is what Android's default type is called when it is read, and "default" when it is written. */
private val EXTRA_NAME = Kind(
	"extraNames", Nickname.CONTENT_ITEM_TYPE, "value",
	mapOf(
		"nickname" to Nickname.TYPE_DEFAULT, "initials" to Nickname.TYPE_INITIALS,
		"maidenName" to Nickname.TYPE_MAIDEN_NAME, "shortName" to Nickname.TYPE_SHORT_NAME,
		"otherName" to Nickname.TYPE_OTHER_NAME,
	),
	aliases = mapOf("default" to Nickname.TYPE_DEFAULT),
)

private val KINDS = listOf(PHONE, EMAIL, ADDRESS, IM, URL, RELATIONSHIP, DATE, EXTRA_NAME)

@Suppress("DEPRECATION")
private val PROTOCOLS = mapOf(
	"aim" to Im.PROTOCOL_AIM, "googleTalk" to Im.PROTOCOL_GOOGLE_TALK, "icq" to Im.PROTOCOL_ICQ,
	"jabber" to Im.PROTOCOL_JABBER, "msn" to Im.PROTOCOL_MSN, "netmeeting" to Im.PROTOCOL_NETMEETING,
	"qq" to Im.PROTOCOL_QQ, "skype" to Im.PROTOCOL_SKYPE, "yahoo" to Im.PROTOCOL_YAHOO,
	"custom" to Im.PROTOCOL_CUSTOM,
)

private val MIMES = listOf(StructuredName.CONTENT_ITEM_TYPE, Organization.CONTENT_ITEM_TYPE, Note.CONTENT_ITEM_TYPE) +
	KINDS.map { it.mime }

/** What the fields of a query give when it names none. */
private val DEFAULT_FIELDS = setOf(
	"phoneNumbers", "emails", "addresses", "note", "birthday", "dates", "instantMessageAddresses", "urlAddresses",
	"extraNames", "relationships", "phoneticFirstName", "phoneticLastName", "phoneticMiddleName", "namePrefix",
	"nameSuffix", "name", "firstName", "middleName", "lastName", "nickname", "id", "jobTitle", "company",
	"department", "image", "imageAvailable", "isFavorite",
)

private val PROJECTION = arrayOf(
	Data._ID, Data.RAW_CONTACT_ID, Data.CONTACT_ID, Data.LOOKUP_KEY, Data.MIMETYPE, Data.DISPLAY_NAME,
	"photo_uri", "photo_thumb_uri", Data.STARRED, Data.IS_PRIMARY,
	"data1", "data2", "data3", "data4", "data5", "data6", "data7", "data8", "data9", "data10",
)

private fun Cursor.string(column: String): String? =
	getColumnIndex(column).takeIf { it >= 0 && !isNull(it) }?.let { getString(it) }

private fun Cursor.int(column: String): Int =
	getColumnIndex(column).takeIf { it >= 0 && !isNull(it) }?.let { getInt(it) } ?: 0

private fun Map<String, Any?>.compact(): Map<String, Any?> = filterValues { it != null }

/** A contact, put together from its rows in the phone's data. */
private class Found(val id: String) {
	var rawContactId: String? = null
	var lookupKey: String? = null
	var displayName: String? = null
	var photo: String? = null
	var rawPhoto: String? = null
	var firstName: String? = null
	var middleName: String? = null
	var lastName: String? = null
	var prefix: String? = null
	var suffix: String? = null
	var phoneticFirstName: String? = null
	var phoneticMiddleName: String? = null
	var phoneticLastName: String? = null
	var company: String? = null
	var jobTitle: String? = null
	var department: String? = null
	var note: String? = null
	var isFavorite = false
	val items = mutableMapOf<String, MutableList<Map<String, Any?>>>()
	val dates = mutableListOf<Pair<String, String?>>()

	val finalFirstName get() = firstName ?: displayName.orEmpty()
	val finalLastName get() = lastName ?: displayName.orEmpty()

	fun read(c: Cursor) {
		if (rawContactId == null) rawContactId = c.string(Data.RAW_CONTACT_ID)
		if (lookupKey == null) lookupKey = c.string(Data.LOOKUP_KEY)
		isFavorite = c.int(Data.STARRED) == 1
		c.string(Data.DISPLAY_NAME)?.takeIf { it.isNotEmpty() && displayName.isNullOrEmpty() }?.let { displayName = it }
		if (rawPhoto.isNullOrEmpty()) rawPhoto = c.string("photo_uri")
		if (photo.isNullOrEmpty()) photo = c.string("photo_thumb_uri")
		when (val mime = c.string(Data.MIMETYPE)) {
			StructuredName.CONTENT_ITEM_TYPE -> {
				firstName = c.string(StructuredName.GIVEN_NAME)
				middleName = c.string(StructuredName.MIDDLE_NAME)
				lastName = c.string(StructuredName.FAMILY_NAME)
				prefix = c.string(StructuredName.PREFIX)
				suffix = c.string(StructuredName.SUFFIX)
				phoneticFirstName = c.string(StructuredName.PHONETIC_GIVEN_NAME)
				phoneticMiddleName = c.string(StructuredName.PHONETIC_MIDDLE_NAME)
				phoneticLastName = c.string(StructuredName.PHONETIC_FAMILY_NAME)
			}
			Organization.CONTENT_ITEM_TYPE -> {
				company = c.string(Organization.COMPANY)
				jobTitle = c.string(Organization.TITLE)
				department = c.string(Organization.DEPARTMENT)
			}
			Note.CONTENT_ITEM_TYPE -> note = c.string(Note.NOTE)
			else -> KINDS.firstOrNull { it.mime == mime }?.let { kind ->
				if (kind === DATE) dates.add(label(kind, c) to c.string("data1"))
				items.getOrPut(kind.key) { mutableListOf() }.add(item(kind, c))
			}
		}
	}

	private fun label(kind: Kind, c: Cursor): String {
		val type = c.int("data2")
		if (type == CUSTOM) return c.string("data3") ?: "unknown"
		return kind.types.entries.firstOrNull { it.value == type }?.key ?: "unknown"
	}

	private fun item(kind: Kind, c: Cursor): Map<String, Any?> {
		val map = linkedMapOf<String, Any?>(
			"id" to c.string(Data._ID),
			"label" to label(kind, c),
			kind.data to c.string("data1")?.takeIf { it.isNotEmpty() },
			"isPrimary" to (c.int(Data.IS_PRIMARY) != 0),
		)
		when (kind) {
			PHONE -> map["digits"] = c.string("data1")?.filter { it.isDigit() || it == '.' }?.takeIf { it.isNotEmpty() }
			ADDRESS -> {
				map["street"] = c.string(StructuredPostal.STREET)
				map["poBox"] = c.string(StructuredPostal.POBOX)
				map["neighborhood"] = c.string(StructuredPostal.NEIGHBORHOOD)
				map["city"] = c.string(StructuredPostal.CITY)
				map["region"] = c.string(StructuredPostal.REGION)
				map["state"] = c.string(StructuredPostal.REGION)
				map["postalCode"] = c.string(StructuredPostal.POSTCODE)
				map["country"] = c.string(StructuredPostal.COUNTRY)
			}
			IM -> {
				@Suppress("DEPRECATION")
				val protocol = c.int(Im.PROTOCOL)
				map["service"] = PROTOCOLS.entries.firstOrNull { it.value == protocol }?.key ?: "unknown"
			}
		}
		return map.compact().let { if (it.containsKey("isPrimary")) it else it + ("isPrimary" to false) }
	}

	private fun contactType(): String {
		val hasName = !firstName.isNullOrEmpty() || !middleName.isNullOrEmpty() || !lastName.isNullOrEmpty()
		return if (!company.isNullOrEmpty() && !hasName) "company" else "person"
	}

	/** Months are as in JavaScript, from 0. */
	private fun dateMap(value: String?): MutableMap<String, Any?>? {
		val full = Regex("""^(\d{4})-(\d{2})-(\d{2})""").find(value.orEmpty())
		val noYear = Regex("""^--(\d{2})-(\d{2})""").find(value.orEmpty())
		val map = linkedMapOf<String, Any?>()
		when {
			full != null -> {
				map["year"] = full.groupValues[1].toInt()
				map["month"] = full.groupValues[2].toInt() - 1
				map["day"] = full.groupValues[3].toInt()
			}
			noYear != null -> {
				map["month"] = noYear.groupValues[1].toInt() - 1
				map["day"] = noYear.groupValues[2].toInt()
			}
			else -> return null
		}
		map["format"] = "gregorian"
		return map
	}

	fun toMap(fields: Set<String>): Map<String, Any?> {
		val map = linkedMapOf<String, Any?>(
			"lookupKey" to lookupKey,
			"id" to id,
			"name" to if (!displayName.isNullOrEmpty()) displayName else "$firstName $lastName",
			"contactType" to contactType(),
			"imageAvailable" to (!photo.isNullOrEmpty() || !rawPhoto.isNullOrEmpty()),
			"isFavorite" to isFavorite,
		)
		for ((key, value) in listOf(
			"firstName" to firstName, "middleName" to middleName, "lastName" to lastName, "nameSuffix" to suffix,
			"namePrefix" to prefix, "phoneticFirstName" to phoneticFirstName, "phoneticLastName" to phoneticLastName,
			"phoneticMiddleName" to phoneticMiddleName, "company" to company, "jobTitle" to jobTitle,
			"department" to department,
		)) {
			if (!value.isNullOrEmpty()) map[key] = value
		}
		if ("image" in fields && !photo.isNullOrEmpty()) map["image"] = mapOf("uri" to photo)
		if ("rawImage" in fields && !rawPhoto.isNullOrEmpty()) map["rawImage"] = mapOf("uri" to rawPhoto)
		if ("note" in fields && !note.isNullOrEmpty()) map["note"] = note
		for (kind in listOf(PHONE, EMAIL, ADDRESS, IM, URL, RELATIONSHIP)) {
			val list = items[kind.key]
			if (kind.key in fields && !list.isNullOrEmpty()) map[kind.key] = list
		}
		for (extra in items[EXTRA_NAME.key].orEmpty()) {
			val value = extra[EXTRA_NAME.data] as? String ?: continue
			val label = extra["label"]
			if ("maidenName" in fields && label == "maidenName") map["maidenName"] = value
			if ("nickname" in fields && label == "nickname") map["nickname"] = value
		}
		val showBirthday = "birthday" in fields
		val showDates = "dates" in fields
		if (showBirthday || showDates) {
			val shown = mutableListOf<Map<String, Any?>>()
			val raw = mutableListOf<Map<String, Any?>>()
			for ((label, value) in dates) {
				raw.add(mapOf("type" to label, "value" to value))
				val details = dateMap(value) ?: continue
				if (showBirthday && label == "birthday") {
					map["birthday"] = details
				} else {
					details["label"] = label
					shown.add(details)
				}
			}
			if (showDates && shown.isNotEmpty()) map["dates"] = shown
			if (raw.isNotEmpty()) map["rawDates"] = raw
		}
		return map
	}
}

/** The contacts of the phone, as expo-contacts' legacy functions have them. */
class ContactsModule : Module() {
	private val resolver get() = context.contentResolver
	private var observer: ContentObserver? = null

	init {
		asyncFunction("getPermissionsAsync") { permissions(READ, WRITE) }
		asyncFunction("requestPermissionsAsync") { requestPermissions(READ, WRITE) }

		asyncFunction("getContactsAsync") { args ->
			ensureRead()
			query(args.options(0))
		}

		asyncFunction("hasContactsAsync") {
			ensureRead()
			val cursor = resolver.query(Contacts.CONTENT_URI, arrayOf(Contacts._ID), null, null, null)
				?: throw ModuleError("ERR_CONTACTS_CHECK_FAILED", "Couldn't check if there are any contacts")
			cursor.use { it.moveToFirst() }
		}

		asyncFunction("addContactAsync") { args ->
			ensureWrite()
			addContact(args.options(0))
		}

		asyncFunction("updateContactAsync") { args ->
			ensureWrite()
			updateContact(args.options(0))
		}

		asyncFunction("removeContactAsync") { args ->
			ensureWrite()
			val id = args.string(0)
			resolver.delete(Uri.withAppendedPath(Contacts.CONTENT_URI, id), null, null)
		}

		asyncFunction("shareContactAsync") { args ->
			val lookupKey = lookupKeyOf(args.string(0))
				?: throw ModuleError("ERR_LOOKUP_KEY_NOT_FOUND", "Couldn't find lookup key for contact")
			val intent = Intent(Intent.ACTION_SEND).apply {
				type = Contacts.CONTENT_VCARD_TYPE
				putExtra(Intent.EXTRA_STREAM, Uri.withAppendedPath(Contacts.CONTENT_VCARD_URI, lookupKey))
				putExtra(Intent.EXTRA_SUBJECT, args.stringOrNull(1))
				addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
			}
			withContext(Dispatchers.Main) { activity.startActivity(Intent.createChooser(intent, null)) }
			Unit
		}

		// The address of the vCard of a contact, not a file, as in Expo.
		asyncFunction("writeContactToFileAsync") { args ->
			ensureRead()
			val id = args.options(0).stringOrNull("id")
			val lookupKey = lookupKeyOf(id) ?: throw ModuleError("ERR_LOOKUP_KEY_NOT_FOUND", "Couldn't find lookup key for contact")
			Uri.withAppendedPath(Contacts.CONTENT_VCARD_URI, lookupKey).toString()
		}

		asyncFunction("presentFormAsync") { args ->
			ensureRead()
			val id = args.stringOrNull(0)
			val contact = args[1] as? Options
			val intent = when {
				id != null -> {
					val found = load(id, DEFAULT_FIELDS) ?: throw ModuleError("ERR_CONTACT_NOT_FOUND", "Couldn't find contact")
					Intent(Intent.ACTION_EDIT).setDataAndType(
						Contacts.getLookupUri(id.toLong(), found.lookupKey),
						Contacts.CONTENT_ITEM_TYPE,
					)
				}
				contact != null -> Intent(Intent.ACTION_INSERT, Contacts.CONTENT_URI).apply {
					val name = listOfNotNull(contact.stringOrNull("firstName"), contact.stringOrNull("lastName")).joinToString(" ")
					putExtra(ContactsContract.Intents.Insert.NAME, name.ifEmpty { contact.stringOrNull("name") })
					putParcelableArrayListExtra(ContactsContract.Intents.Insert.DATA, ArrayList(rows(contact)))
				}
				else -> throw ModuleError("ERR_INVALID_ARGUMENT", "presentFormAsync needs a contact id or a contact")
			}
			// It says nothing of what the person did in the form, as in Expo.
			launch(StartActivityForResult(), intent)
			0
		}

		asyncFunction("presentContactPickerAsync") {
			val result = launch(StartActivityForResult(), Intent(Intent.ACTION_PICK).setType(Contacts.CONTENT_TYPE))
			val id = result.data?.data?.lastPathSegment
			if (result.resultCode == android.app.Activity.RESULT_OK && id != null) {
				withContext(Dispatchers.IO) { load(id, DEFAULT_FIELDS)?.toMap(DEFAULT_FIELDS) }
			} else {
				null
			}
		}
	}

	private fun ensureRead() {
		if (permissions(READ)["granted"] != true) {
			throw ModuleError("ERR_MISSING_PERMISSION", "Missing $READ permission")
		}
	}

	private fun ensureWrite() {
		ensureRead()
		if (permissions(WRITE)["granted"] != true) {
			throw ModuleError("ERR_MISSING_PERMISSION", "Missing $WRITE permission")
		}
	}

	// A change of the contacts is told only while somebody listens, and only to who may read them.
	override fun onObserve(event: String, observed: Boolean) {
		if (event != EVENT_NAME) return
		observer?.let(resolver::unregisterContentObserver)
		observer = null
		if (!observed || permissions(READ)["granted"] != true) return
		val next = object : ContentObserver(Handler(Looper.getMainLooper())) {
			override fun onChange(selfChange: Boolean) {
				emit(EVENT_NAME, mapOf("body" to null))
			}
		}
		resolver.registerContentObserver(Contacts.CONTENT_URI, true, next)
		resolver.registerContentObserver(RawContacts.CONTENT_URI, true, next)
		observer = next
	}

	override fun onDestroy() {
		observer?.let(resolver::unregisterContentObserver)
		observer = null
	}

	// Reading

	private fun lookupKeyOf(id: String?): String? {
		if (id == null) return null
		val cursor = resolver.query(Contacts.CONTENT_URI, arrayOf(Contacts.LOOKUP_KEY), "${Contacts._ID} = ?", arrayOf(id), null)
		return cursor?.use { if (it.moveToFirst()) it.getString(0) else null }
	}

	private fun contacts(selection: String?, arguments: Array<String>?): Map<String, Found> {
		val mimes = MIMES.joinToString(",") { "?" }
		val all = "${Data.MIMETYPE} IN ($mimes)" + (selection?.let { " AND ($it)" } ?: "")
		val cursor = resolver.query(Data.CONTENT_URI, PROJECTION, all, (MIMES + arguments.orEmpty()).toTypedArray(), null)
			?: return emptyMap()
		val found = LinkedHashMap<String, Found>()
		cursor.use {
			while (it.moveToNext()) {
				val id = it.string(Data.CONTACT_ID) ?: continue
				found.getOrPut(id) { Found(id) }.read(it)
			}
		}
		return found
	}

	private fun load(id: String, @Suppress("UNUSED_PARAMETER") fields: Set<String>): Found? =
		contacts("${Data.CONTACT_ID} = ?", arrayOf(id)).values.firstOrNull()

	private fun ids(value: Any?): List<String> = when (value) {
		null -> emptyList()
		is Args -> List(value.size) { value.string(it) }
		else -> listOf(value.toString())
	}

	private fun query(options: Options): Map<String, Any?> {
		val fields = options.listOrNull("fields")?.let { list -> List(list.size) { list.string(it) }.toSet() } ?: DEFAULT_FIELDS
		val pageSize = options.intOrNull("pageSize") ?: 0
		val pageOffset = options.intOrNull("pageOffset") ?: 0
		val wanted = ids(options["id"])
		val name = options.stringOrNull("name")
		val list: List<Found> = when {
			wanted.isNotEmpty() -> wanted.mapNotNull { load(it, fields) }
			!name.isNullOrBlank() -> {
				val cursor = resolver.query(
					Contacts.CONTENT_URI, arrayOf(Contacts._ID), "${Contacts.DISPLAY_NAME_PRIMARY} LIKE ?",
					arrayOf("%$name%"), null,
				)
				val matching = cursor?.use { generateSequence { if (it.moveToNext()) it.getString(0) else null }.toList() }.orEmpty()
				if (matching.isEmpty()) emptyList() else contacts("${Data.CONTACT_ID} IN (${matching.joinToString(",") { "?" }})", matching.toTypedArray()).values.toList()
			}
			else -> contacts(null, null).values.toList()
		}
		// Only the contacts of a page are sorted and cut, as in Expo.
		val sorted = if (wanted.isNotEmpty()) list else when (options.stringOrNull("sort")) {
			"firstName" -> list.sortedWith { a, b -> a.finalFirstName.compareTo(b.finalFirstName, ignoreCase = true) }
			"lastName" -> list.sortedWith { a, b -> a.finalLastName.compareTo(b.finalLastName, ignoreCase = true) }
			else -> list
		}
		val page = if (wanted.isNotEmpty() || pageSize == 0) sorted else sorted.drop(pageOffset).take(pageSize)
		return mapOf(
			"data" to page.map { it.toMap(fields) },
			"hasNextPage" to (wanted.isEmpty() && pageSize > 0 && pageOffset + pageSize < sorted.size),
			"hasPreviousPage" to (wanted.isEmpty() && pageOffset > 0),
		)
	}

	// Writing

	private fun typeOf(kind: Kind, label: String?): Int = label?.let { kind.types[it] ?: kind.aliases[it] } ?: CUSTOM

	/** The rows of a list: one for each item, ready for the phone's data. */
	private fun listRows(kind: Kind, items: Args): List<ContentValues> = List(items.size) { index ->
		val item = items.options(index)
		val label = item.stringOrNull("label")
		val type = typeOf(kind, label)
		val data = item.stringOrNull(kind.data)
		if (data == null && kind !== ADDRESS && kind !== DATE) {
			throw ModuleError("ERR_INVALID_ARGUMENT", "${kind.key}[$index] needs \"${kind.data}\"")
		}
		ContentValues().apply {
			put(Data.MIMETYPE, kind.mime)
			put("data2", type)
			if (type == CUSTOM && label != null) put("data3", label)
			if (item.booleanOrNull("isPrimary") == true) put(Data.IS_PRIMARY, 1)
			when (kind) {
				ADDRESS -> {
					item.stringOrNull("street")?.let { put(StructuredPostal.STREET, it) }
					item.stringOrNull("poBox")?.let { put(StructuredPostal.POBOX, it) }
					item.stringOrNull("neighborhood")?.let { put(StructuredPostal.NEIGHBORHOOD, it) }
					item.stringOrNull("city")?.let { put(StructuredPostal.CITY, it) }
					(item.stringOrNull("region") ?: item.stringOrNull("state"))?.let { put(StructuredPostal.REGION, it) }
					item.stringOrNull("postalCode")?.let { put(StructuredPostal.POSTCODE, it) }
					item.stringOrNull("country")?.let { put(StructuredPostal.COUNTRY, it) }
				}
				DATE -> put("data1", dateText(item) ?: throw ModuleError("ERR_INVALID_ARGUMENT", "dates[$index] needs a \"day\" and a \"month\""))
				IM -> {
					put("data1", data)
					@Suppress("DEPRECATION")
					put(Im.PROTOCOL, PROTOCOLS[item.stringOrNull("service")] ?: Im.PROTOCOL_CUSTOM)
				}
				else -> put("data1", data)
			}
		}
	}

	/** The date as Android keeps it. The month is from 0, as in JavaScript. */
	private fun dateText(item: Options): String? {
		val year = item.intOrNull("year")?.takeIf { it > 0 }
		val month = item.intOrNull("month")?.takeIf { it >= 0 }?.plus(1)
		val day = item.intOrNull("day")?.takeIf { it > 0 }
		return when {
			year != null && month != null && day != null -> String.format(Locale.US, "%04d-%02d-%02d", year, month, day)
			month != null && day != null -> String.format(Locale.US, "--%02d-%02d", month, day)
			else -> null
		}
	}

	private fun nameRow(input: Options): ContentValues? {
		val keys = mapOf(
			"firstName" to StructuredName.GIVEN_NAME, "middleName" to StructuredName.MIDDLE_NAME,
			"lastName" to StructuredName.FAMILY_NAME, "namePrefix" to StructuredName.PREFIX,
			"nameSuffix" to StructuredName.SUFFIX, "phoneticFirstName" to StructuredName.PHONETIC_GIVEN_NAME,
			"phoneticMiddleName" to StructuredName.PHONETIC_MIDDLE_NAME, "phoneticLastName" to StructuredName.PHONETIC_FAMILY_NAME,
		)
		val values = ContentValues()
		for ((key, column) in keys) input.stringOrNull(key)?.let { values.put(column, it) }
		// A contact with a `name` only: the phone splits it into the parts.
		if (!keys.keys.take(3).any { input.stringOrNull(it) != null }) {
			input.stringOrNull("name")?.let { values.put(StructuredName.DISPLAY_NAME, it) }
		}
		return if (values.size() == 0) null else values.apply { put(Data.MIMETYPE, StructuredName.CONTENT_ITEM_TYPE) }
	}

	private fun organizationRow(input: Options): ContentValues? {
		val values = ContentValues()
		input.stringOrNull("company")?.let { values.put(Organization.COMPANY, it) }
		input.stringOrNull("jobTitle")?.let { values.put(Organization.TITLE, it) }
		input.stringOrNull("department")?.let { values.put(Organization.DEPARTMENT, it) }
		return if (values.size() == 0) null else values.apply { put(Data.MIMETYPE, Organization.CONTENT_ITEM_TYPE) }
	}

	private fun noteRow(input: Options): ContentValues? =
		input.stringOrNull("note")?.let { ContentValues().apply { put(Data.MIMETYPE, Note.CONTENT_ITEM_TYPE); put(Note.NOTE, it) } }

	private fun photoRow(input: Options): ContentValues? {
		val image = input["image"] as? Options ?: return null
		val uri = image.stringOrNull("uri") ?: return null
		if (!uri.startsWith("file://") && !uri.startsWith("content://") && !uri.startsWith("android.resource://")) {
			throw ModuleError(
				"ERR_REMOTE_IMAGE_URI",
				"Only file:// URIs are supported for contact images. Provided URI: '$uri'. Download the image first, and give a local file URI.",
			)
		}
		return ContentValues().apply {
			put(Data.MIMETYPE, Photo.CONTENT_ITEM_TYPE)
			put(Photo.PHOTO, photoBytes(Uri.parse(uri)))
		}
	}

	/** A picture that is not larger than the phone keeps. */
	private fun photoBytes(uri: Uri): ByteArray {
		fun open() = resolver.openInputStream(uri) ?: throw ModuleError("ERR_IMAGE_DECODING", "Couldn't decode the contact image at '$uri'.")
		val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
		open().use { BitmapFactory.decodeStream(it, null, bounds) }
		val longest = maxOf(bounds.outWidth, bounds.outHeight)
		var sample = 1
		while (longest / (sample * 2) >= 720) sample *= 2
		val bitmap = open().use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample }) }
			?: throw ModuleError("ERR_IMAGE_DECODING", "Couldn't decode the contact image at '$uri'. Make sure it is a readable image file.")
		return ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.JPEG, 80, it) }.toByteArray()
	}

	/** All the rows that a contact in JavaScript has, without those that say who it belongs to. */
	private fun rows(input: Options): List<ContentValues> {
		val rows = mutableListOf<ContentValues>()
		listOfNotNull(nameRow(input), organizationRow(input), noteRow(input), photoRow(input)).let(rows::addAll)
		for (kind in KINDS) input.listOrNull(kind.key)?.let { rows.addAll(listRows(kind, it)) }
		(input["birthday"] as? Options)?.let { birthday ->
			rows.addAll(listRows(DATE, birthdayList(birthday)))
		}
		extraNameRows(input).let(rows::addAll)
		return rows
	}

	/** The birthday is a date with the label "birthday". */
	private fun birthdayList(birthday: Options) =
		Args(listOf(Options(birthday.keys.associateWith { birthday[it] } + ("label" to "birthday"))))

	private fun extraNameRows(input: Options): List<ContentValues> = listOf(
		"nickname" to Nickname.TYPE_DEFAULT, "maidenName" to Nickname.TYPE_MAIDEN_NAME,
	).mapNotNull { (key, type) ->
		input.stringOrNull(key)?.let {
			ContentValues().apply {
				put(Data.MIMETYPE, Nickname.CONTENT_ITEM_TYPE)
				put("data1", it)
				put("data2", type)
			}
		}
	}

	private fun addContact(input: Options): String {
		val ops = ArrayList<ContentProviderOperation>()
		ops.add(
			ContentProviderOperation.newInsert(RawContacts.CONTENT_URI)
				.withValue(RawContacts.ACCOUNT_TYPE, null)
				.withValue(RawContacts.ACCOUNT_NAME, null)
				.withValue(RawContacts.STARRED, if (input.booleanOrNull("isFavorite") == true) 1 else 0)
				.build(),
		)
		for (values in rows(input)) {
			ops.add(
				ContentProviderOperation.newInsert(Data.CONTENT_URI)
					.withValueBackReference(Data.RAW_CONTACT_ID, 0)
					.withValues(values)
					.build(),
			)
		}
		val result = resolver.applyBatch(ContactsContract.AUTHORITY, ops)
		val rawUri = result.firstOrNull()?.uri ?: throw ModuleError("ERR_ADD_CONTACT", "Given contact couldn't be added")
		val cursor = resolver.query(rawUri, arrayOf(RawContacts.CONTACT_ID), null, null, null)
			?: throw ModuleError("ERR_RETRIEVE_ID", "Couldn't get the contact id")
		return cursor.use {
			it.moveToFirst()
			it.getLong(0).toString()
		}
	}

	private fun updateContact(input: Options): String {
		val id = input.stringOrNull("id") ?: throw ModuleError("ERR_CONTACT_NOT_FOUND", "Couldn't find contact")
		val found = load(id, DEFAULT_FIELDS) ?: throw ModuleError("ERR_CONTACT_NOT_FOUND", "Couldn't find contact")
		val raw = found.rawContactId ?: throw ModuleError("ERR_CONTACT_UPDATE", "Given contact couldn't be updated")
		val where = "${Data.RAW_CONTACT_ID} = ? AND ${Data.MIMETYPE} = ?"

		fun insert(values: ContentValues) {
			resolver.insert(Data.CONTENT_URI, ContentValues(values).apply { put(Data.RAW_CONTACT_ID, raw) })
		}
		fun delete(mime: String, extra: String? = null) {
			resolver.delete(Data.CONTENT_URI, where + (extra?.let { " AND $it" } ?: ""), arrayOf(raw, mime))
		}
		// A row that is there is changed, and one that is not there is made.
		fun upsert(values: ContentValues?) {
			values ?: return
			val mime = values.getAsString(Data.MIMETYPE)
			val change = ContentValues(values).apply { remove(Data.MIMETYPE) }
			if (resolver.update(Data.CONTENT_URI, change, where, arrayOf(raw, mime)) == 0) insert(values)
		}

		upsert(nameRow(input))
		upsert(organizationRow(input))
		upsert(noteRow(input))
		photoRow(input)?.let {
			delete(Photo.CONTENT_ITEM_TYPE)
			insert(it)
		}
		input.booleanOrNull("isFavorite")?.let {
			val values = ContentValues().apply { put(Contacts.STARRED, if (it) 1 else 0) }
			resolver.update(Contacts.CONTENT_URI, values, "${Contacts._ID} = ?", arrayOf(id))
		}
		// A list that is there replaces the one of the contact; one that is not there is left as it is.
		for (kind in KINDS) {
			if (kind === DATE || kind === EXTRA_NAME) continue
			input.listOrNull(kind.key)?.let {
				delete(kind.mime)
				listRows(kind, it).forEach(::insert)
			}
		}
		val dates = input.listOrNull("dates")
		val birthday = input["birthday"] as? Options
		if (dates != null) {
			delete(DATE.mime)
			listRows(DATE, dates).forEach(::insert)
		}
		if (birthday != null) {
			delete(DATE.mime, "${Data.DATA2} = ${Event.TYPE_BIRTHDAY}")
			listRows(DATE, birthdayList(birthday)).forEach(::insert)
		}
		val extras = input.listOrNull(EXTRA_NAME.key)
		if (extras != null) {
			delete(EXTRA_NAME.mime)
			listRows(EXTRA_NAME, extras).forEach(::insert)
		}
		for (values in extraNameRows(input)) {
			delete(Nickname.CONTENT_ITEM_TYPE, "${Data.DATA2} = ${values.getAsInteger("data2")}")
			insert(values)
		}
		return id
	}
}
