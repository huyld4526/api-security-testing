
function validateConfig(config) {
    const errors = [];

    // Kiểm tra Base URL
    let parsedUrl;

    try {
        parsedUrl = new URL(config.baseUrl);
    } catch (error) {
        errors.push('Base URL is invalid.');
    }

    // Kiểm tra máy chủ có nằm trong danh sách cho phép không
    if (parsedUrl && !config.allowedHosts.includes(parsedUrl.hostname)) {
        errors.push('Base URL host is not allowed.');
    }

    // Kiểm tra danh sách HTTP Methods
    if (!Array.isArray(config.allowedMethods) ||
        config.allowedMethods.length === 0) {
        errors.push('Allowed methods must not be empty.');
    }

    // Kiểm tra thời gian chờ mỗi request
    if (!Number.isInteger(config.requestTimeout) ||
        config.requestTimeout <= 0) {
        errors.push('Request timeout must be a positive integer.');
    }

    // Kiểm tra tổng thời gian thực thi
    if (!Number.isInteger(config.executionTimeout) ||
        config.executionTimeout <= 0) {
        errors.push('Execution timeout must be a positive integer.');
    }

    // Kiểm tra số vòng lặp
    if (!Number.isInteger(config.iterationLimit) ||
        config.iterationLimit <= 0) {
        errors.push('Iteration limit must be a positive integer.');
    }

    if (errors.length > 0) {
        return {
            valid: false,
            errors
        };
    }

    return {
        valid: true,
        errors: []
    };
}

module.exports = validateConfig;
