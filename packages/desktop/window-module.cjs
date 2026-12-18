function bindWindowRequest(window, request) {
	return (options) =>
		new Promise((resolve, reject) => {
			request(window.getNativeWindowHandle(), JSON.stringify(options), (error, response) => {
				try {
					if (error) throw new Error(error);
					const result = JSON.parse(response);
					if (result.error) {
						throw Object.assign(new Error(result.error.message), { nativeCode: result.error.code });
					}
					resolve(result.value);
				} catch (cause) {
					reject(cause);
				}
			});
		});
}

module.exports = { bindWindowRequest };
