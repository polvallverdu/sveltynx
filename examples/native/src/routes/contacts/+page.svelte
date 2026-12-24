<script lang="ts">
	import * as Contacts from '@sveltynx/contacts';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails, later, waitFor } from '#lib/checks.ts';

	let said = $state('Nothing asked yet');
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	let granted = false;
	const isAndroid = device.platform === 'android';

	/** A contact that only this test uses: it has a name that nobody else has, and it is always deleted. */
	async function withContact<Result>(
		contact: Contacts.Contact,
		body: (id: string) => Promise<Result>
	) {
		const id = await Contacts.addContactAsync(contact);
		try {
			return await body(id);
		} finally {
			await Contacts.removeContactAsync(id).catch((error) => note(`cleanup failed: ${error}`));
		}
	}

	const unique = `Sveltynx${Math.random().toString(36).slice(2, 8)}`;

	const checks = {
		'the permission class gives the same as the function': async () => {
			const permission = new Contacts.ContactsPermission();
			equal(permission.current, null);
			const stop = $effect.root(() => {
				$effect(() => {
					void permission.current;
				});
			});
			try {
				await waitFor('the permission', () => permission.current);
				const answer = await Contacts.getPermissionsAsync();
				equal(permission.current, answer);
				equal(permission.granted, answer.granted);
			} finally {
				stop();
			}
		},
		'knows the permission': async () => {
			const permission = await Contacts.getPermissionsAsync();
			granted = permission.granted;
			note(`permission ${JSON.stringify(permission)}`);
			equal(permission.granted, permission.status === 'granted');
			equal(await Contacts.isAvailableAsync(), true);
		},
		'does nothing without the permission': async () => {
			if (granted) return;
			await fails(() => Contacts.getContactsAsync(), /Missing android.permission.READ_CONTACTS/);
			await fails(() => Contacts.hasContactsAsync(), /Missing android.permission.READ_CONTACTS/);
			await fails(() => Contacts.addContactAsync({ name: 'x', contactType: Contacts.ContactTypes.Person }), /Missing android.permission/);
		},
		'has what Android has': async () => {
			if (!isAndroid) return;
			await fails(() => Contacts.getGroupsAsync({}), /is not available on android/);
			await fails(() => Contacts.getContainersAsync({}), /is not available on android/);
			await fails(() => Contacts.createGroupAsync('x'), /is not available on android/);
			await fails(() => Contacts.getDefaultContainerIdAsync(), /is not available on android/);
			await fails(() => Contacts.presentAccessPickerAsync(), /is not available on android/);
		},
		'adds, reads, changes and removes a contact': async () => {
			if (!granted) return;
			await withContact(
				{
					contactType: Contacts.ContactTypes.Person,
					name: `Ada ${unique}`,
					firstName: 'Ada',
					lastName: unique,
					company: 'Analytical Engines',
					jobTitle: 'Countess',
					note: 'The first programmer',
					isFavorite: true,
					phoneNumbers: [{ label: 'mobile', number: '+34 600 000 111' }, { label: 'work', number: '972 000 222', isPrimary: true }],
					emails: [{ label: 'work', email: 'ada@example.com' }, { label: 'home', email: 'ada@home.example' }],
					addresses: [{ label: 'home', street: '1 Main St', city: 'Girona', region: 'Catalonia', postalCode: '17001', country: 'Spain' }],
					urlAddresses: [{ label: 'homepage', url: 'https://example.com/ada' }],
					relationships: [{ label: 'spouse', name: 'Lord Lovelace' }],
					instantMessageAddresses: [{ label: 'home', username: 'ada', service: 'skype' }],
					birthday: { day: 10, month: 11, year: 1815 },
					dates: [{ label: 'anniversary', day: 8, month: 6 }]
				},
				async (id) => {
					const contact = await Contacts.getContactByIdAsync(id);
					note(`contact ${JSON.stringify(contact)}`);
					equal(contact?.id, id);
					equal([contact?.firstName, contact?.lastName], ['Ada', unique]);
					equal(contact?.name, `Ada ${unique}`);
					equal(contact?.contactType, 'person');
					equal([contact?.company, contact?.jobTitle], ['Analytical Engines', 'Countess']);
					equal(contact?.note, 'The first programmer');
					equal(contact?.isFavorite, true);
					equal(
						contact?.phoneNumbers?.map((phone) => [phone.label, phone.number, phone.isPrimary]),
						[['mobile', '+34 600 000 111', false], ['work', '972 000 222', true]]
					);
					equal(contact?.phoneNumbers?.[0].digits, '34600000111');
					equal(contact?.emails?.map((email) => [email.label, email.email]), [['work', 'ada@example.com'], ['home', 'ada@home.example']]);
					const [home] = (contact?.addresses ?? []) as Record<string, unknown>[];
					equal([home.label, home.street, home.city, home.region, home.postalCode, home.country], ['home', '1 Main St', 'Girona', 'Catalonia', '17001', 'Spain']);
					equal(contact?.urlAddresses?.map((url) => [url.label, url.url]), [['homepage', 'https://example.com/ada']]);
					equal(contact?.relationships?.map((who) => [who.label, who.name]), [['spouse', 'Lord Lovelace']]);
					equal(contact?.instantMessageAddresses?.map((im) => [im.username, im.service]), [['ada', 'skype']]);
					// Months start at 0, as in JavaScript.
					equal(contact?.birthday, { year: 1815, month: 11, day: 10, format: 'gregorian' });
					equal(contact?.dates, [{ month: 6, day: 8, format: 'gregorian', label: 'anniversary' }]);

					// A change leaves what it does not name.
					await Contacts.updateContactAsync({
						id,
						jobTitle: 'Mathematician',
						nickname: 'Lady A',
						emails: [{ label: 'other', email: 'ada@new.example' }],
						birthday: { day: 11, month: 11, year: 1815 }
					});
					const changed = await Contacts.getContactByIdAsync(id);
					equal([changed?.firstName, changed?.company, changed?.jobTitle, changed?.note], ['Ada', 'Analytical Engines', 'Mathematician', 'The first programmer']);
					equal(changed?.nickname, 'Lady A');
					equal(changed?.emails?.map((email) => [email.label, email.email]), [['other', 'ada@new.example']]);
					equal(changed?.phoneNumbers?.length, 2);
					equal(changed?.birthday?.day, 11);
					equal(changed?.dates?.length, 1);

					// Only the fields that are asked for.
					const few = await Contacts.getContactByIdAsync(id, [Contacts.Fields.PhoneNumbers]);
					equal(few?.phoneNumbers?.length, 2);
					equal(few?.emails, undefined);
					equal(few?.note, undefined);
					equal(few?.firstName, 'Ada');

					equal(await Contacts.hasContactsAsync(), true);
					const vcard = await Contacts.writeContactToFileAsync({ id });
					equal(typeof vcard === 'string' && vcard.startsWith('content://'), true);
				}
			);
		},
		'finds contacts by name, and in pages': async () => {
			if (!granted) return;
			const people = ['Zed', 'Amy', 'Moe'];
			const ids: string[] = [];
			try {
				for (const first of people) {
					ids.push(
						await Contacts.addContactAsync({
							contactType: Contacts.ContactTypes.Person,
							name: `${first} ${unique}`,
							firstName: first,
							lastName: unique
						})
					);
				}
				const byName = await Contacts.getContactsAsync({ name: unique });
				equal(byName.data.map((contact) => contact.firstName).sort(), ['Amy', 'Moe', 'Zed']);
				equal((await Contacts.getContactsAsync({ name: `Nobody${unique}` })).data.length, 0);
				equal((await Contacts.getContactsAsync({ id: ids })).data.length, 3);

				const first = await Contacts.getPagedContactsAsync({ name: unique, pageSize: 2, pageOffset: 0, sort: Contacts.SortTypes.FirstName });
				equal(first.data.map((contact) => contact.firstName), ['Amy', 'Moe']);
				equal([first.hasNextPage, first.hasPreviousPage], [true, false]);
				const second = await Contacts.getPagedContactsAsync({ name: unique, pageSize: 2, pageOffset: 2, sort: Contacts.SortTypes.FirstName });
				equal(second.data.map((contact) => contact.firstName), ['Zed']);
				equal([second.hasNextPage, second.hasPreviousPage], [false, true]);
				await fails(() => Contacts.getPagedContactsAsync({ pageSize: -1 }), /pageSize/);
				equal(await Contacts.getContactByIdAsync('99999999'), undefined);
			} finally {
				for (const id of ids) await Contacts.removeContactAsync(id).catch(() => {});
			}
			equal((await Contacts.getContactsAsync({ name: unique })).data.length, 0);
		},
		'a contact with only a name, or a company': async () => {
			if (!granted) return;
			await withContact({ contactType: Contacts.ContactTypes.Person, name: `Only ${unique}` }, async (id) => {
				equal((await Contacts.getContactByIdAsync(id))?.name, `Only ${unique}`);
			});
			await withContact({ contactType: Contacts.ContactTypes.Company, name: '', company: `Firm ${unique}` }, async (id) => {
				const firm = await Contacts.getContactByIdAsync(id);
				equal([firm?.contactType, firm?.company], ['company', `Firm ${unique}`]);
			});
			await fails(
				() => Contacts.addContactAsync({ contactType: Contacts.ContactTypes.Person, name: 'x', image: { uri: 'https://example.com/a.png' } }),
				/Only file:\/\/ URIs/
			);
		},
		'tells when the contacts change': async () => {
			if (!granted) return;
			let changes = 0;
			const subscription = Contacts.addContactsChangeListener(() => changes++);
			try {
				await later(300);
				const id = await Contacts.addContactAsync({ contactType: Contacts.ContactTypes.Person, name: `Heard ${unique}`, firstName: 'Heard', lastName: unique });
				await waitFor('the change', () => changes > 0);
				await Contacts.removeContactAsync(id);
			} finally {
				subscription.remove();
			}
			await later(500);
			const before = changes;
			const id = await Contacts.addContactAsync({ contactType: Contacts.ContactTypes.Person, name: `Quiet ${unique}`, firstName: 'Quiet', lastName: unique });
			await later(800);
			await Contacts.removeContactAsync(id);
			equal(changes, before);
		}
	};

	const iosChecks = {
		'has contacts permission': async () => equal((await Contacts.getPermissionsAsync()).granted, true),
		'creates, queries, updates and deletes its own contact and group': async () => {
			const container = await Contacts.getDefaultContainerIdAsync();
			equal((await Contacts.getContainersAsync({ containerId: [container] })).map((item) => item.id), [container]);
			const group = await Contacts.createGroupAsync(`Sveltynx group ${unique}`, container);
			try {
				const id = await Contacts.addContactAsync({
					contactType: Contacts.ContactTypes.Person,
					name: `Sveltynx ${unique}`, firstName: 'Sveltynx', lastName: unique,
					phoneNumbers: [{ label: 'mobile', number: '+15550100010' }]
				}, container);
				try {
					equal((await Contacts.getContactByIdAsync(id))?.lastName, unique);
					await Contacts.updateContactAsync({ id, firstName: 'Updated', name: `Updated ${unique}`, contactType: Contacts.ContactTypes.Person });
					equal((await Contacts.getContactByIdAsync(id))?.firstName, 'Updated');
					await Contacts.addExistingContactToGroupAsync(id, group);
					equal((await Contacts.getContactsAsync({ groupId: group })).data.map((item) => item.id), [id]);
					equal((await Contacts.getContainersAsync({ contactId: id })).some((item) => item.id === container), true);
					await Contacts.removeContactFromGroupAsync(id, group);
					equal((await Contacts.getContactsAsync({ groupId: group })).data, []);
				} finally {
					await Contacts.removeContactAsync(id);
				}
				await Contacts.updateGroupNameAsync(`Renamed ${unique}`, group);
				equal((await Contacts.getGroupsAsync({ groupId: group }))[0]?.name, `Renamed ${unique}`);
			} finally {
				await Contacts.removeGroupAsync(group);
			}
			equal(await Contacts.getGroupsAsync({ groupId: group }), []);
		}
	};

	async function ask() {
		try {
			note(`asked: ${JSON.stringify(await Contacts.requestPermissionsAsync())}`);
		} catch (error) {
			note(`asking failed: ${error}`);
		}
	}

	async function pick() {
		try {
			note(`picked: ${JSON.stringify(await Contacts.presentContactPickerAsync())}`);
		} catch (error) {
			note(`picking failed: ${error}`);
		}
	}

	async function form() {
		try {
			note(
				`form: ${JSON.stringify(
					await Contacts.presentFormAsync(null, {
						contactType: Contacts.ContactTypes.Person,
						name: 'Written by Sveltynx',
						firstName: 'Written',
						lastName: 'Sveltynx',
						phoneNumbers: [{ label: 'mobile', number: '600 000 000' }]
					})
				)}`
			);
		} catch (error) {
			note(`form failed: ${error}`);
		}
	}
</script>

<Checks title="contacts" checks={device.platform === 'ios' ? iosChecks : checks}>
	<Text>{said}</Text>
	<Button ontap={ask}>Ask for the permission</Button>
	<Button ontap={pick}>Pick a contact</Button>
	<Button ontap={form}>Open the form of a new contact</Button>
</Checks>
