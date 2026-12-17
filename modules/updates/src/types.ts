/** What is known of a bundle. `createdAt` is when it was built. */
export interface Manifest {
	id: string;
	createdAt: string;
	runtimeVersion: string;
}

export type UpdateCheckResult =
	| { isAvailable: true; isRollBackToEmbedded: false; manifest: Manifest }
	/** The website went back to a version older than the installed app, which then uses its own bundle. */
	| { isAvailable: false; isRollBackToEmbedded: true; manifest: undefined }
	| { isAvailable: false; isRollBackToEmbedded: false; manifest: undefined };

export type UpdateFetchResult =
	| { isNew: true; isRollBackToEmbedded: false; manifest: Manifest }
	| { isNew: false; isRollBackToEmbedded: true; manifest: undefined }
	| { isNew: false; isRollBackToEmbedded: false; manifest: undefined };
