package dev.sveltynx.filesystem

import android.content.Context
import android.net.Uri
import android.os.ParcelFileDescriptor
import dev.sveltynx.ModuleError
import dev.sveltynx.SharedObject
import dev.sveltynx.fileOf
import java.io.Closeable
import java.io.IOException
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.channels.FileChannel

/** An open file, JavaScript's `FileHandle`. The modes are those of `FileMode` in `types.ts`. */
internal class Handle(context: Context, uri: String, private val mode: String) : SharedObject(), Closeable {
	private val owner: Closeable
	private val channel: FileChannel

	init {
		if (uri.startsWith("content:")) {
			if (mode == "rw") throw ModuleError("ERR_INVALID_ARGUMENT", "Another app's file can be read or written, not both")
			val file: ParcelFileDescriptor = context.contentResolver.openFileDescriptor(Uri.parse(uri), mode)
				?: throw ModuleError("ERR_FILE_NOT_FOUND", "There is nothing at $uri")
			owner = file
			channel = if (mode == "r") FileInputStream(file.fileDescriptor).channel
				else FileOutputStream(file.fileDescriptor).channel
		} else {
			val file = fileOf(uri)
			if (!file.isFile) throw ModuleError("ERR_FILE_NOT_FOUND", "There is no file at $uri")
			val access = RandomAccessFile(file, if (mode == "r") "r" else "rw")
			owner = access
			channel = access.channel
			if (mode == "wt") channel.truncate(0)
			if (mode == "wa") channel.position(channel.size())
		}
	}

	val isOpen get() = channel.isOpen

	var offset: Long
		get() = open().position()
		set(value) {
			if (value < 0) throw ModuleError("ERR_INVALID_ARGUMENT", "An offset cannot be $value")
			open().position(value)
		}
	val size get() = open().size()

	private fun open(): FileChannel {
		if (!channel.isOpen) throw ModuleError("ERR_FILE_CLOSED", "This file was closed")
		return channel
	}

	@Synchronized
	fun read(length: Int): ByteArray {
		if (mode != "r" && mode != "rw") throw ModuleError("ERR_FILE_MODE", "This file was not opened for reading")
		if (length < 0) throw ModuleError("ERR_INVALID_ARGUMENT", "A length cannot be $length")
		open()
		val buffer = ByteBuffer.allocate(length.toLong().coerceAtMost((size - offset).coerceAtLeast(0)).toInt())
		while (buffer.hasRemaining() && channel.read(buffer) >= 0) Unit
		return buffer.array().copyOf(buffer.position())
	}

	@Synchronized
	fun write(bytes: ByteArray) {
		if (mode == "r") throw ModuleError("ERR_FILE_MODE", "This file was not opened for writing")
		open()
		val buffer = ByteBuffer.wrap(bytes)
		while (buffer.hasRemaining()) channel.write(buffer)
	}

	override fun close() {
		channel.close()
		owner.close()
	}

	override fun onRelease() {
		try {
			close()
		} catch (_: IOException) {
		}
	}
}
