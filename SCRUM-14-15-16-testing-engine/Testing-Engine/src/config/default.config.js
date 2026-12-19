
const config = {
    // Địa chỉ API của môi trường lab
    baseUrl: 'http://localhost:8888',

    // Danh sách máy chủ được phép kiểm thử
    allowedHosts: [
        'localhost',
        '127.0.0.1'
    ],

    // Các phương thức HTTP được phép
    allowedMethods: [
        'GET',
        'POST',
        'PUT',
        'PATCH',
        'DELETE'
    ],

    // Thời gian chờ tối đa cho mỗi request (ms)
    requestTimeout: 10000,

    // Thời gian tối đa cho một lần thực thi (ms)
    executionTimeout: 60000,

    // Số lần lặp tối đa
    iterationLimit: 1
};

module.exports = config;
