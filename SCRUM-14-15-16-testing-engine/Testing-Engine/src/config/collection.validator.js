
const validateRequestScope = require('./scope.validator');

function validateCollection(collection, config) {
    const errors = [];

    function checkItems(items, folderName = '') {
        if (!Array.isArray(items)) {
            return;
        }

        items.forEach((item) => {
            const currentName = folderName
                ? `${folderName}/${item.name}`
                : item.name;

            // Nếu là folder thì kiểm tra các request bên trong
            if (Array.isArray(item.item)) {
                checkItems(item.item, currentName);
                return;
            }

            // Nếu là request thì kiểm tra phạm vi
            if (item.request) {
                const result = validateRequestScope(
                    {
                        method: item.request.method,
                        url: item.request.url.raw ||
                            item.request.url
                    },
                    config
                );

                if (!result.valid) {
                    errors.push({
                        request: currentName,
                        errors: result.errors
                    });
                }
            }
        });
    }

    checkItems(collection.item);

    return {
        valid: errors.length === 0,
        errors
    };
}

module.exports = validateCollection;
