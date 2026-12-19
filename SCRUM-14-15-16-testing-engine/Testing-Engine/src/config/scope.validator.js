
function validateRequestScope(request, config) {
    const errors = [];

    const method = request.method
        ? request.method.toUpperCase()
        : '';

    if (!config.allowedMethods.includes(method)) {
        errors.push('HTTP method is not allowed.');
    }

    let requestUrl;

    try {
        requestUrl = new URL(request.url.toString());
    } catch (error) {
        errors.push('Request URL is invalid.');
    }

    if (requestUrl) {
        if (!config.allowedHosts.includes(requestUrl.hostname)) {
            errors.push('Request host is outside the allowed scope.');
        }

        const baseUrl = new URL(config.baseUrl);

        if (requestUrl.protocol !== baseUrl.protocol) {
            errors.push('Request protocol does not match the lab configuration.');
        }

        if (requestUrl.port !== baseUrl.port) {
            errors.push('Request port does not match the lab configuration.');
        }
    }

    return {
        valid: errors.length === 0,
        errors
    };
}

module.exports = validateRequestScope;
