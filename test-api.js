const http = require('http');

const data = JSON.stringify({
  dbName: 'kq',
  startDate: '2026-04-01',
  endDate: '2026-04-28',
  page: 1,
  pageSize: 5
});

const options = {
  hostname: 'localhost',
  port: 3000,
  path: '/api/attendance/detail',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length
  }
};

const req = http.request(options, (res) => {
  let body = '';
  res.on('data', (chunk) => body += chunk);
  res.on('end', () => {
    console.log('状态码:', res.statusCode);
    console.log('响应类型:', res.headers['content-type']);
    console.log('响应内容:', body.substring(0, 500));
    
    if (body.startsWith('<')) {
      console.log('\n❌ 错误：服务器返回了HTML！');
      console.log('请确保重启了服务器。');
    } else {
      try {
        const json = JSON.parse(body);
        console.log('\n✅ 成功！');
        console.log('记录数:', json.data?.records?.length);
      } catch (e) {
        console.log('\n❌ JSON解析失败');
      }
    }
  });
});

req.on('error', (e) => {
  console.error('请求错误:', e.message);
});

req.write(data);
req.end();
