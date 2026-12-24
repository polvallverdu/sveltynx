import { beforeNavigate } from "$app/navigation";
import { updated } from "$app/state";

/**
 * An installed website can stay open for days. When the server has a newer version, the next link
 * loads that one, so that old pages do not ask a new server. For the outermost layout. In the phone's
 * app it does nothing.
 */
export function useNewVersion() {
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) location.href = to.url.href;
	});
}
