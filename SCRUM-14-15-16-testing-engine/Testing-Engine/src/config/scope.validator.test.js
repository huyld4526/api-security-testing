
const config = require('./default.config');
const validateRequestScope = require('./scope.validator');

const testCases = [
    {
        name: 'GET request to allowed host',
        request: {
            method: 'GET',
            url: 'http://localhost:8888/api/test'
        },
        expected: true
    },
    {
        name: 'POST request to allowed host',
        request: {
            method: 'POST',
            url: 'http://localhost:8888/api/test'
        },
        expected: true
    },
    {
        name: 'Request to external host',
        request: {
            method: 'GET',
            url: 'https://example.com/api/test'
        },
        expected: false
    },
    {
        name: 'Request with disallowed method',
        request: {
            method: 'TRACE',
            url: 'http://localhost:8888/api/test'
        },
        expected: false
    },
    {
        name: 'Request with invalid URL',
        request: {
            method: 'GET',
            url: 'invalid-url'
        },
        expected: false
    }
];

let passed = 0;
let failed = 0;

console.log('================================');
console.log('     SCOPE VALIDATOR TEST');
console.log('================================');

testCases.forEach((testCase, index) => {
    const result = validateRequestScope(
        testCase.request,
        config
    );

    const success = result.valid === testCase.expected;

    if (success) {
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
