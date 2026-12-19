const http = require('http');

const server = http.createServer((req, res) => {
    if (req.url === '/delay') {
        console.log('Received request. Waiting 5 seconds...');

        setTimeout(() => {
            res.writeHead(200, {
                'Content-Type': 'application/json'
            });

            res.end(JSON.stringify({
                message: 'Delayed response'
            }));
        }, 5000);

        return;
    }

    res.writeHead(404);
    res.end('Not Found');
});

server.listen(3000, '127.0.0.1', () => {
    console.log('Timeout test server running at http://127.0.0.1:3000');
});