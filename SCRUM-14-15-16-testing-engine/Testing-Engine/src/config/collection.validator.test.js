
const config = require('./default.config');
const validateCollection = require('./collection.validator');

const testCases = [
    {
        name: 'Collection with allowed requests',
        collection: {
            item: [
                {
                    name: 'GET Local API',
                    request: {
                        method: 'GET',
                        url: {
                            raw: 'http://localhost:8888/api/test'
                        }
                    }
                },
                {
                    name: 'POST Local API',
                    request: {
                        method: 'POST',
                        url: {
                            raw: 'http://localhost:8888/api/test'
                        }
                    }
                }
            ]
        },
        expected: true
    },
    {
        name: 'Collection with external request',
        collection: {
            item: [
                {
                    name: 'GET Local API',
                    request: {
                        method: 'GET',
                        url: {
                            raw: 'http://localhost:8888/api/test'
                        }
                    }
                },
                {
                    name: 'GET External API',
                    request: {
                        method: 'GET',
                        url: {
                            raw: 'https://example.com/api/test'
                        }
                    }
                }
            ]
        },
        expected: false
    },
    {
        name: 'Collection with disallowed method',
        collection: {
            item: [
                {
                    name: 'TRACE API',
                    request: {
                        method: 'TRACE',
                        url: {
                            raw: 'http://localhost:8888/api/test'
                        }
                    }
                }
            ]
        },
        expected: false
    },
    {
        name: 'Collection with nested folder',
        collection: {
            item: [
                {
                    name: 'Authentication',
                    item: [
                        {
                            name: 'Login',
                            request: {
                                method: 'POST',
                                url: {
                                    raw: 'http://localhost:8888/api/login'
                                }
                            }
                        }
                    ]
                }
            ]
        },
        expected: true
    }
];

let passed = 0;
let failed = 0;

console.log('================================');
console.log('   COLLECTION VALIDATOR TEST');
console.log('================================');

testCases.forEach((testCase) => {
    const result = validateCollection(
        testCase.collection,
        config
    );

    if (result.valid === testCase.expected) {
        passed++;
        console.log(`PASS - ${testCase.name}`);
    } else {
        failed++;
        console.log(`FAIL - ${testCase.name}`);
        console.log('Expected:', testCase.expected);
        console.log('Actual:', result.valid);
        console.log('Errors:', result.errors);
    }
});

console.log('================================');
console.log(`Total: ${testCases.length}`);
console.log(`Passed: ${passed}`);
console.log(`Failed: ${failed}`);
console.log('================================');

if (failed > 0) {
    process.exitCode = 1;
}
