import { createHash } from 'node:crypto';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const sum = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** Says what came: the fields and files of a form, or the body itself. */
export const POST: RequestHandler = async ({ request, cookies }) => {
	const about = { origin: request.headers.get('origin'), cookie: cookies.get('files') ?? null };
	if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) {
		const bytes = new Uint8Array(await request.arrayBuffer());
		const type = request.headers.get('content-type');
		return json({ ...about, type, size: bytes.length, sha256: sum(bytes) });
	}
	const fields: Record<string, unknown> = {};
	for (const [field, value] of await request.formData()) {
		if (typeof value === 'string') fields[field] = value;
		else {
			const sha256 = sum(new Uint8Array(await value.arrayBuffer()));
			fields[field] = { name: value.name, type: value.type, size: value.size, sha256 };
		}
	}
	return json({ ...about, fields });
};
export const PUT = POST;
