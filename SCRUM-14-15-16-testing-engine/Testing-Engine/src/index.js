
const newman = require('newman');
const path = require('path');
const fs = require('fs');

const config = require('./config/default.config');
const validateConfig = require('./config/config.validator');
const validateCollection = require('./config/collection.validator');

function startTestingEngine() {
    console.log('================================');
    console.log('       TESTING ENGINE');
    console.log('================================');

    // Bước 1: Kiểm tra cấu hình
    console.log('Validating configuration...');

    const configResult = validateConfig(config);

    if (!configResult.valid) {
        console.error('Configuration is invalid:');

        configResult.errors.forEach((error) => {
            console.error('- ' + error);
        });

        process.exitCode = 1;
        return;
    }

    console.log('Configuration is valid.');

    // Bước 2: Đọc Postman Collection
    const collectionPath = path.join(
        __dirname,
        '..',
        'collections',
        'sample-collection.json'
    );

    let collection;

    try {
        collection = JSON.parse(
            fs.readFileSync(collectionPath, 'utf8')
        );
    } catch (error) {
        console.error('Cannot read Collection:', error.message);
        process.exitCode = 1;
        return;
    }

    // Bước 3: Kiểm tra phạm vi Collection
    console.log('Validating Collection scope...');

    const scopeResult = validateCollection(collection, config);

    if (!scopeResult.valid) {
        console.error('Collection is outside the allowed scope:');

        scopeResult.errors.forEach((item) => {
            console.error('- Request:', item.request);

            item.errors.forEach((error) => {
                console.error('  + ' + error);
            });
        });

        console.error('Execution blocked.');
        process.exitCode = 1;
        return;
    }

    console.log('Collection scope is valid.');

    // Bước 4: Thực thi Newman
    console.log('Starting API test execution...');

    newman.run(
        {
            collection: collectionPath,
            reporters: 'cli',
            timeoutRequest: config.requestTimeout,
            timeout: config.executionTimeout,
            iterationCount: config.iterationLimit
        },
        function (err) {
            if (err) {
                console.error('Collection execution failed:', err);
                process.exitCode = 1;
                return;
            }

            console.log('================================');
            console.log('Testing Engine execution completed.');
            console.log('================================');
        }
    );
}

startTestingEngine();
