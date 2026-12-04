import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Real SQL Server and RabbitMQ, with local-only Auth and SMTP test servers.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dockerImage = process.env.NOTI_TEST_DOCKER_IMAGE;
const project = path.join(root, 'NotificationService.Api', 'NotificationService.Api.csproj');
const migrationsProject = path.join(root, 'NotificationService.Infrastructure', 'NotificationService.Infrastructure.csproj');
const dll = path.join(root, 'NotificationService.Api', 'bin', 'Debug', 'net10.0', 'NotificationService.Api.dll');
const sqlContainer = process.env.NOTI_TEST_SQL_CONTAINER;
const sqlPassword = process.env.NOTI_TEST_SQL_PASSWORD;
const rabbitUser = process.env.NOTI_TEST_RABBIT_USER;
const rabbitPassword = process.env.NOTI_TEST_RABBIT_PASSWORD;
assert(sqlContainer && sqlPassword && rabbitUser && rabbitPassword,
  'Set NOTI_TEST_SQL_CONTAINER, NOTI_TEST_SQL_PASSWORD, NOTI_TEST_RABBIT_USER and NOTI_TEST_RABBIT_PASSWORD');
const rabbitUrl = process.env.NOTI_TEST_RABBIT_URL || 'http://127.0.0.1:15672';
const rabbitAmqpPort = process.env.NOTI_TEST_RABBIT_AMQP_PORT || '5672';
const sqlAddress = process.env.NOTI_TEST_SQL_ADDRESS || 'localhost,14331';
const suffix = randomUUID().replaceAll('-', '');
const database = `noti_test_${suffix}`;
const freshDatabase = `noti_fresh_${suffix}`;
const vhost = `noti-test-${suffix}`;
const queue = 'notification.events';
const adminId = randomUUID();
const secondAdminId = randomUUID();
const temporary = mkdtempSync(path.join(tmpdir(), 'noti-test-'));
const applications = [];
const receivedMail = [];
const deadLetters = [];
let authUnavailable = false;
let smtpUnavailable = false;
let tokenRequests = 0;
let recipientRequests = 0;
let recipientCount = 1;
let directoryOverride = null;
let lookupUnavailable = false;
let lookupMissing = false;
let lookupRequests = 0;
const sockets = new Set();

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'integration', use: 'sig', alg: 'RS256' };
const jwt = (userId = adminId, role = 'ADMIN') => {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${encode({ alg: 'RS256', kid: jwk.kid })}.${encode({
    sub: userId, role, iss: 'farm-auth', aud: 'farm-api', nbf: now - 10, exp: now + 3600,
  })}`;
  return `${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url')}`;
};

const auth = http.createServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/.well-known/openid-configuration') {
    response.end(JSON.stringify({ issuer: 'farm-auth', jwks_uri: `${authUrl}/keys` }));
  } else if (request.url === '/keys') {
    response.end(JSON.stringify({ keys: [jwk] }));
  } else if (request.url === '/connect/token') {
    tokenRequests++;
    let body = '';
    for await (const chunk of request) body += chunk;
    const form = new URLSearchParams(body);
    if (form.get('grant_type') !== 'client_credentials' ||
        form.get('client_id') !== 'notification-service' || form.get('client_secret') !== 'integration-secret') {
      response.writeHead(401).end('{}');
      return;
    }
    response.end(JSON.stringify({ access_token: 'integration-service-token', token_type: 'Bearer' }));
  } else if (request.url === '/internal/v1/users/notification-recipients') {
    recipientRequests++;
    if (request.headers.authorization !== 'Bearer integration-service-token') {
      response.writeHead(401).end('{}');
      return;
    }
    if (authUnavailable) response.writeHead(503).end('{}');
    else response.end(JSON.stringify({ result: directoryOverride ?? [
      { userId: adminId, email: 'admin@noti.test', role: 'ADMIN' },
      { userId: secondAdminId, email: 'second@noti.test', role: 'ADMIN' },
    ].slice(0, recipientCount) }));
  } else if (request.url.startsWith('/internal/v1/notification-missions/') || request.url.startsWith('/api/v1/farms/')) {
    assert.equal(request.headers.authorization, 'Bearer integration-service-token');
    lookupRequests++;
    if (lookupUnavailable) { response.writeHead(503).end('{}'); return; }
    if (lookupMissing) { response.writeHead(404).end('{}'); return; }
    response.end(JSON.stringify({ name: request.url.startsWith('/api/v1/farms/')
      ? 'Farm 1 & <vườn>' : 'Thu thập ánh sáng <test>' }));
  } else response.writeHead(404).end('{}');
});

const smtp = net.createServer(socket => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
  socket.on('error', () => {});
  socket.write('220 local notification test SMTP\r\n');
  let buffer = '';
  let data = false;
  let message = '';
  socket.on('data', chunk => {
    buffer += chunk.toString();
    let end;
    while ((end = buffer.indexOf('\r\n')) >= 0) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (data) {
        if (line === '.') {
          data = false;
          receivedMail.push(message);
          message = '';
          socket.write('250 accepted\r\n');
        } else message += `${line}\r\n`;
      } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250 localhost\r\n');
      else if (/^MAIL FROM/i.test(line)) socket.write(smtpUnavailable ? '451 unavailable\r\n' : '250 OK\r\n');
      else if (/^DATA$/i.test(line)) {
        data = true;
        socket.write('354 send data\r\n');
      } else if (/^QUIT$/i.test(line)) socket.end('221 bye\r\n');
      else socket.write('250 OK\r\n');
    }
  });
});

const listen = server => new Promise(resolve => server.listen(0, dockerImage ? '0.0.0.0' : '127.0.0.1', () => resolve(server.address().port)));
const authUrl = `http://${dockerImage ? 'host.docker.internal' : '127.0.0.1'}:${await listen(auth)}`;
const smtpPort = await listen(smtp);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function waitFor(check, label, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await pause(300);
  }
  throw new Error(`Timed out: ${label}`);
}
function sql(statement, target = database) {
  return execFileSync('docker', ['exec', '-i', '-e', 'SQLCMDPASSWORD', sqlContainer,
    '/opt/mssql-tools18/bin/sqlcmd', '-C', '-S', 'localhost', '-U', 'sa', '-d', target,
    '-b', '-I', '-h', '-1', '-W'], { input: `SET NOCOUNT ON;\n${statement}\nGO\n`, encoding: 'utf8',
      env: { ...process.env, SQLCMDPASSWORD: sqlPassword } }).trim();
}
async function rabbit(route, method = 'GET', body) {
  const response = await fetch(`${rabbitUrl}/api/${route}`, {
    method, headers: { Authorization: `Basic ${Buffer.from(`${rabbitUser}:${rabbitPassword}`).toString('base64')}`,
      'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`RabbitMQ ${method} ${route} returned ${response.status}`);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
function event(type = 'alert.created', payload = {}) {
  return { eventId: randomUUID(), eventType: type, version: 1, producer: 'integration',
    occurredAt: new Date().toISOString(), payload: type === 'alert.created' ? {
      alertId: randomUUID(), type: 'OUT_OF_RANGE', severity: 'HIGH', message: 'Integration alert', ...payload,
    } : { missionId: randomUUID(), farmId: randomUUID(), uavId: randomUUID(), gatewayId: randomUUID(),
      newStatus: 'FAILED', changedAt: new Date().toISOString(), ...payload } };
}
async function publish(message) {
  const result = await rabbit(`exchanges/${vhost}/farm.events/publish`, 'POST', {
    properties: { delivery_mode: 2, message_id: message.eventId }, routing_key: message.eventType,
    payload: JSON.stringify(message), payload_encoding: 'string',
  });
  assert.equal(result.routed, true);
}
async function collectDeadLetters() {
  const messages = await rabbit(`queues/${vhost}/${queue}.dlq/get`, 'POST', {
    count: 100, ackmode: 'ack_requeue_false', encoding: 'auto', truncate: 50000,
  });
  deadLetters.push(...messages);
}
async function start(overrides = {}) {
  const reservation = net.createServer();
  const port = await listen(reservation);
  await new Promise(resolve => reservation.close(resolve));
  const app = { url: `http://127.0.0.1:${port}`, logs: '' };
  const settings = {
    cwd: path.dirname(project), windowsHide: true,
    env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development',
      ConnectionStrings__Default: `Server=${sqlAddress};Database=${database};User Id=sa;Password=${sqlPassword};TrustServerCertificate=True`,
      Jwt__MetadataAddress: `${authUrl}/.well-known/openid-configuration`,
      RabbitMq__Enabled: 'true', RabbitMq__Host: dockerImage ? 'host.docker.internal' : '127.0.0.1', RabbitMq__Port: rabbitAmqpPort,
      RabbitMq__VirtualHost: vhost,
      RabbitMq__User: rabbitUser, RabbitMq__Password: rabbitPassword,
      Notifications__RecipientSource: 'UserAuth', Notifications__MissionSource: 'Direct',
      UserAuth__BaseUrl: `${authUrl}/`, UserAuth__ClientSecret: 'integration-secret',
      Mission__BaseUrl: `${authUrl}/`, FarmDevice__BaseUrl: `${authUrl}/`,
      Notifications__PublicAppUrl: 'https://farm.example.test',
      Email__Enabled: 'true', Email__Host: dockerImage ? 'host.docker.internal' : '127.0.0.1', Email__Port: String(smtpPort),
      Email__EnableSsl: 'false', Email__From: 'notifications@noti.test',
      Email__RetrySeconds: '2', Email__MaxAttempts: '3',
      Logging__LogLevel__Default: 'Warning', ...overrides },
    stdio: ['ignore', 'pipe', 'pipe'],
  };
  if (dockerImage) {
    app.container = `noti-integration-${randomUUID()}`;
    const keys = Object.keys(settings.env).filter(key => key.includes('__') || key === 'ASPNETCORE_ENVIRONMENT' || key === 'GOOGLE_APPLICATION_CREDENTIALS');
    app.process = spawn('docker', ['run', '--rm', '--name', app.container, '-p', `127.0.0.1:${port}:8080`,
      ...keys.flatMap(key => ['-e', key]), '--entrypoint', 'dotnet', dockerImage, 'NotificationService.Api.dll'], settings);
  } else app.process = spawn('dotnet', [dll, '--urls', app.url], settings);
  applications.push(app);
  app.process.stdout.on('data', data => { app.logs += data; });
  app.process.stderr.on('data', data => { app.logs += data; });
  await waitFor(async () => {
    if (app.process.exitCode !== null) throw new Error(`Application exited: ${app.logs}`);
    try { return (await fetch(`${app.url}/health`)).ok; } catch { return false; }
  }, 'application startup');
  return app;
}
async function stop(app) {
  if (app.process.exitCode !== null || app.process.signalCode !== null) return;
  const exited = new Promise(resolve => app.process.once('exit', resolve));
  if (app.container) execFileSync('docker', ['stop', '-t', '2', app.container], { stdio: 'pipe' });
  else app.process.kill();
  await exited;
}
async function api(app, route, method = 'GET', token = jwt(), body) {
  const headers = { Origin: 'https://fieldline.online', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`${app.url}/api/notifications${route}`, { method,
    headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const processed = id => Number(sql(`SELECT COUNT(*) FROM ProcessedNotificationEvents WHERE EventId='${id}'`)) === 1;
const emailSent = id => Number(sql(`SELECT COUNT(*) FROM NotificationEmails WHERE EventId='${id}' AND SentAt IS NOT NULL`)) > 0;

try {
  sql(`CREATE DATABASE [${database}]; CREATE DATABASE [${freshDatabase}];`, 'master');
  await rabbit(`vhosts/${vhost}`, 'PUT', {});
  await rabbit(`permissions/${vhost}/${encodeURIComponent(rabbitUser)}`, 'PUT',
    { configure: '.*', write: '.*', read: '.*' });

  // Exercise upgrade from the earlier SourceEventId schema, including backfill.
  const migrationScript = path.join(temporary, 'previous.sql');
  if (!dockerImage) execFileSync('dotnet', ['ef', 'migrations', 'script', '0', '20261116150000_AddSourceEventId',
    '--no-build', '--project', migrationsProject, '--startup-project', project, '--output', migrationScript], {
    env: { ...process.env, ConnectionStrings__Default: 'Server=localhost;Database=unused;Integrated Security=true;TrustServerCertificate=True' },
    stdio: 'pipe',
  });
  sql(readFileSync(dockerImage ? process.env.NOTI_TEST_PREVIOUS_MIGRATION_SCRIPT : migrationScript, 'utf8').replace(/^\uFEFF/, ''));
  const legacyId = randomUUID();
  sql(`INSERT INTO Notifications (Id,UserId,Title,Message,Type,IsRead,CreatedAt,SourceEventId)
       VALUES (NEWID(),'${adminId}','Legacy','Legacy','ALERT',0,SYSUTCDATETIME(),'${legacyId}')`);
  let app = await start();
  assert(processed(legacyId));
  assert.equal(Number(sql('SELECT COUNT(*) FROM NotificationEmails')), 0);
  console.log('PASS upgrade migration backfills processed events without sending historical email');

  const fresh = await start({ ConnectionStrings__Default:
    `Server=${sqlAddress};Database=${freshDatabase};User Id=sa;Password=${sqlPassword};TrustServerCertificate=True`,
    RabbitMq__Enabled: 'false', Email__Enabled: 'false' });
  assert.equal(Number(sql("SELECT COUNT(*) FROM sys.tables WHERE name IN ('Notifications','NotificationEmails','ProcessedNotificationEvents','PushSubscriptions','PushDeliveries')", freshDatabase)), 5);
  await stop(fresh);
  console.log('PASS migrations apply to a fresh database');

  await waitFor(async () => {
    try { return (await rabbit(`queues/${vhost}/${queue}`)).consumers === 1; } catch { return false; }
  }, 'RabbitMQ consumer');
  assert.equal((await api(app, '/me', 'GET', '')).status, 401);
  const serviceToken = jwt(adminId, 'SERVICE');
  const operatorToken = jwt(randomUUID(), 'OPERATOR');
  const notificationRoute = `/${randomUUID()}`;
  for (const [method, route] of [
    ['GET', '/me'],
    ['GET', '/unread-count'],
    ['PATCH', `${notificationRoute}/read`],
    ['PATCH', '/read-all'],
    ['DELETE', notificationRoute],
  ]) {
    assert.equal((await api(app, route, method, serviceToken)).status, 403);
  }
  assert.equal((await api(app, '/me', 'GET', operatorToken)).status, 200);
  assert.equal((await api(app, '', 'POST', operatorToken)).status, 403);
  console.log('PASS notification inbox role restrictions');

  const emptyId = '00000000-0000-0000-0000-000000000000';
  assert.equal((await api(app, '/me', 'GET', jwt(emptyId, 'ADMIN'))).status, 401);
  const recipientId = randomUUID();
  const recipientToken = jwt(recipientId, 'OPERATOR');
  const otherToken = jwt(randomUUID(), 'OPERATOR');
  const adminToken = jwt();
  const manual = { userId: recipientId, title: 'Manual notice', message: 'Inbox API test' };
  assert.equal((await api(app, '', 'POST', jwt(emptyId, 'ADMIN'), manual)).status, 401);
  assert.equal((await api(app, '', 'POST', adminToken, { ...manual, userId: emptyId })).status, 400);
  assert.equal((await api(app, '', 'POST', adminToken, { ...manual, title: ' ' })).status, 400);

  const first = await api(app, '', 'POST', adminToken, manual);
  assert.equal(first.status, 201);
  const { notificationId } = await first.json();
  assert(notificationId);
  const second = await api(app, '', 'POST', adminToken, { ...manual, title: 'Second notice' });
  assert.equal(second.status, 201);
  const secondId = (await second.json()).notificationId;
  const unread = async () => (await (await api(app, '/unread-count', 'GET', recipientToken)).json()).unreadCount;
  const inbox = async () => (await api(app, '/me', 'GET', recipientToken)).json();
  assert.equal(await unread(), 2);
  assert.equal((await inbox()).find(item => item.id === notificationId).type, 'SYSTEM');
  assert.equal((await api(app, `/${notificationId}/read`, 'PATCH', otherToken)).status, 404);
  assert.equal((await api(app, `/${notificationId}`, 'DELETE', otherToken)).status, 404);
  assert.equal(Number(sql(`SELECT COUNT(*) FROM Notifications WHERE Id='${notificationId}' AND IsRead=0 AND ReadAt IS NULL`)), 1);
  const readResponses = await Promise.all([
    api(app, `/${notificationId}/read`, 'PATCH', recipientToken),
    api(app, `/${notificationId}/read`, 'PATCH', recipientToken),
  ]);
  assert.deepEqual(readResponses.map(response => response.status), [200, 200]);
  const readAt = (await inbox()).find(item => item.id === notificationId).readAt;
  assert(readAt);
  assert.equal((await api(app, `/${notificationId}/read`, 'PATCH', recipientToken)).status, 200);
  assert.equal((await inbox()).find(item => item.id === notificationId).readAt, readAt);
  assert.equal(await unread(), 1);
  assert.equal((await (await api(app, '/read-all', 'PATCH', recipientToken)).json()).updatedCount, 1);
  assert.equal((await (await api(app, '/read-all', 'PATCH', recipientToken)).json()).updatedCount, 0);
  assert.equal(await unread(), 0);
  assert.equal((await api(app, `/${notificationId}`, 'DELETE', recipientToken)).status, 204);
  assert.equal((await api(app, `/${notificationId}/read`, 'PATCH', recipientToken)).status, 404);
  assert.equal((await api(app, `/${secondId}`, 'DELETE', recipientToken)).status, 204);
  assert.deepEqual(await inbox(), []);
  console.log('PASS manual create, input validation, unread counts, repeat reads and ownership');

  const emailMissionId = randomUUID(), emailFarmId = randomUUID();
  const sample = event('alert.created', { missionId: emailMissionId, farmId: emailFarmId,
    message: `Sensor LIGHT value 1674.17 lux is below minimum threshold [5000.00, 30000.00] at 2026-12-03T14:29:33.833Z | Mission: ${emailMissionId} | Reading: ${randomUUID()}` });
  await publish(sample);
  await waitFor(() => emailSent(sample.eventId), 'event and SMTP delivery');
  assert(tokenRequests > 0 && recipientRequests > 0);
  assert.equal(receivedMail.length, 1);
  assert(receivedMail[0].includes('admin@noti.test'));
  const emailBody = sql(`SELECT Body FROM NotificationEmails WHERE EventId='${sample.eventId}'`);
  assert(emailBody.includes('Cảm biến LIGHT có giá trị: 1674.17 lux đã vượt ngưỡng cho phép.'));
  assert(emailBody.includes('Nhiệm vụ: Thu thập ánh sáng <test>'));
  assert(emailBody.includes('Trang trại: Farm 1 & <vườn>'));
  assert(emailBody.includes('https://farm.example.test/alerts'));
  assert(!emailBody.includes(emailMissionId) && !emailBody.includes(emailFarmId));
  assert(!emailBody.includes('5000.00') && !emailBody.includes('Reading:') && !emailBody.includes('2026-12-03T'));
  // Decode quoted-printable/base64 MIME alternatives before checking formatting and escaping.
  const rawMail = receivedMail[0];
  const decodedMail = rawMail.replace(/=\r?\n/g, '').replace(/=([\da-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  const htmlPart = /Content-Type: text\/html[^]*?\r\n\r\n([^]*?)(?=\r\n--)/i.exec(rawMail);
  assert(htmlPart, 'HTML alternative is present');
  const html = /Content-Transfer-Encoding: base64/i.test(htmlPart[0])
    ? Buffer.from(htmlPart[1].replace(/\s/g, ''), 'base64').toString('utf8') : decodedMail;
  assert(html.includes('<strong>LIGHT</strong>') && html.includes('<strong>1674.17 lux</strong>'));
  assert(html.includes('&lt;test&gt;') && !html.includes('<test>'));
  assert(html.includes('href="https://farm.example.test/alerts"'));
  let items = await (await api(app, '/me')).json();
  const item = items.find(value => value.sourceEventId === sample.eventId);
  assert(item);
  assert.equal((await api(app, `/${item.id}/read`, 'PATCH', jwt(randomUUID(), 'OPERATOR'))).status, 404);
  assert.equal((await api(app, `/${item.id}/read`, 'PATCH')).status, 200);
  assert.equal((await api(app, `/${item.id}`, 'DELETE')).status, 204);
  await publish(sample);
  await pause(1200);
  assert.equal(Number(sql(`SELECT COUNT(*) FROM Notifications WHERE SourceEventId='${sample.eventId}'`)), 0);
  assert.equal(Number(sql(`SELECT COUNT(*) FROM NotificationEmails WHERE EventId='${sample.eventId}'`)), 1);
  console.log('PASS service-token lookup, web ownership, SMTP delivery and replay after deletion');

  const otherApp = await start();
  const concurrent = event();
  await Promise.all(Array.from({ length: 12 }, () => publish(concurrent)));
  await waitFor(() => emailSent(concurrent.eventId), 'concurrent delivery');
  await pause(1200);
  assert.equal(Number(sql(`SELECT COUNT(*) FROM Notifications WHERE SourceEventId='${concurrent.eventId}'`)), 1);
  assert.equal(Number(sql(`SELECT COUNT(*) FROM NotificationEmails WHERE EventId='${concurrent.eventId}'`)), 1);
  assert.equal(receivedMail.length, 2);
  console.log('PASS two consumers and two email workers avoid duplicate persisted delivery');

  const malformed = { eventId: randomUUID(), eventType: 'alert.created', version: 1, payload: [] };
  await publish(malformed);
  await waitFor(async () => { await collectDeadLetters();
    return deadLetters.some(m => JSON.parse(m.payload).eventId === malformed.eventId);
  }, 'invalid event dead letter');
  assert(!processed(malformed.eventId));
  console.log('PASS malformed event goes directly to DLQ');

  authUnavailable = true;
  const retry = event();
  await publish(retry);
  await waitFor(async () => {
    const state = await rabbit(`queues/${vhost}/${queue}.retry`);
    return state.messages > 0;
  }, 'recipient lookup retry');
  assert(!processed(retry.eventId));
  authUnavailable = false;
  await waitFor(() => emailSent(retry.eventId), 'recovery after Auth outage');
  console.log('PASS temporary Auth failure retries without partial web/email state');

  authUnavailable = true;
  const exhausted = event();
  await publish(exhausted);
  await waitFor(async () => { await collectDeadLetters();
    return deadLetters.some(m => JSON.parse(m.payload).eventId === exhausted.eventId);
  }, 'bounded event retries', 45000);
  const exhaustedMessage = deadLetters.find(m => JSON.parse(m.payload).eventId === exhausted.eventId);
  assert.equal(exhaustedMessage.properties.headers['x-notification-attempt'], 3);
  authUnavailable = false;
  await publish(exhausted);
  await waitFor(() => emailSent(exhausted.eventId), 'replay after resolving Auth failure');
  console.log('PASS three failed attempts end in DLQ and replay succeeds after repair');

  smtpUnavailable = true;
  const emailRetry = event();
  await publish(emailRetry);
  await waitFor(() => Number(sql(`SELECT COUNT(*) FROM NotificationEmails WHERE EventId='${emailRetry.eventId}' AND Attempts=1 AND LastError IS NOT NULL`)) === 1,
    'SMTP failure persisted');
  await stop(otherApp);
  await stop(app);
  assert(processed(emailRetry.eventId));
  smtpUnavailable = false;
  app = await start();
  await waitFor(() => emailSent(emailRetry.eventId), 'email retry after process restart');
  assert.equal(Number(sql(`SELECT Attempts FROM NotificationEmails WHERE EventId='${emailRetry.eventId}'`)), 2);
  console.log('PASS SMTP failure retains web notification and email job survives restart');

  smtpUnavailable = true;
  const failedEmail = event();
  await publish(failedEmail);
  await waitFor(() => Number(sql(`SELECT COUNT(*) FROM NotificationEmails WHERE EventId='${failedEmail.eventId}' AND FailedAt IS NOT NULL AND Attempts=3`)) === 1,
    'email attempts exhausted');
  smtpUnavailable = false;
  console.log('PASS failed email stops after configured maximum attempts');
  const failedDeliveryId = sql(`SELECT Id FROM NotificationEmails WHERE EventId='${failedEmail.eventId}'`);
  assert.equal((await api(app, `/email-deliveries/${failedDeliveryId}/retry`, 'POST', jwt(randomUUID(), 'OPERATOR'))).status, 404);
  assert.equal((await api(app, `/email-deliveries/${failedDeliveryId}/retry`, 'POST')).status, 204);
  await waitFor(() => emailSent(failedEmail.eventId), 'manual retry of failed email');
  assert.equal((await api(app, `/email-deliveries/${failedDeliveryId}/retry`, 'POST')).status, 404);
  console.log('PASS owner-only explicit retry cannot resend an already accepted email');

  recipientCount = 2;
  const multiple = event();
  await publish(multiple);
  await waitFor(() => Number(sql(`SELECT COUNT(*) FROM NotificationEmails WHERE EventId='${multiple.eventId}' AND SentAt IS NOT NULL`)) === 2,
    'multiple admin recipients');
  assert.equal(Number(sql(`SELECT COUNT(*) FROM Notifications WHERE SourceEventId='${multiple.eventId}'`)), 2);
  recipientCount = 1;
  console.log('PASS one web notification and email per admin');

  const mission = event('mission.status_changed', { newStatus: 'PARTIAL' });
  const missionAlert = event('alert.created', { type: 'COLLECTION_FAILED', missionId: mission.payload.missionId });
  await publish(mission);
  await publish(missionAlert);
  await waitFor(() => emailSent(mission.eventId), 'direct mission notification');
  const missionInbox = await (await api(app, '/me')).json();
  assert.equal(missionInbox.find(item => item.sourceEventId === mission.eventId)?.title, 'Mission PARTIAL');
  await pause(1000);
  assert(!processed(missionAlert.eventId));
  await stop(app);
  app = await start({ Notifications__MissionSource: 'Alert' });
  const viaAlert = event('alert.created', { type: 'MISSION_FAILED', missionId: randomUUID() });
  const ignoredDirect = event('mission.status_changed');
  await publish(viaAlert);
  await publish(ignoredDirect);
  await waitFor(() => emailSent(viaAlert.eventId), 'alert mission notification');
  await pause(1000);
  assert(!processed(ignoredDirect.eventId));
  console.log('PASS explicit MissionSource avoids duplicate mission notification paths');

  const connections = await rabbit('connections');
  for (const connection of connections.filter(c => c.vhost === vhost))
    await rabbit(`connections/${encodeURIComponent(connection.name)}`, 'DELETE');
  await pause(6000);
  const afterReconnect = event();
  await publish(afterReconnect);
  await waitFor(() => emailSent(afterReconnect.eventId), 'RabbitMQ reconnect');
  console.log('PASS consumer reconnects and resumes delivery after connection loss');

  const sensorAlert = event('alert.created', { type: 'AIR_TEMP', message: 'AIR_TEMP 39 C exceeds 35 C' });
  await publish(sensorAlert);
  await waitFor(() => emailSent(sensorAlert.eventId), 'sensor-code event web and SMTP delivery');
  const sensorInbox = await (await api(app, '/me')).json();
  const sensorNotice = sensorInbox.find(item => item.sourceEventId === sensorAlert.eventId);
  assert.equal(sensorNotice?.title, 'Alert HIGH: OUT_OF_RANGE (AIR_TEMP)');
  assert.equal(sensorNotice?.message, sensorAlert.payload.message);
  console.log('PASS legacy sensor alert type delivers web and email');

  const pushRoute = '/push-subscriptions';
  const browser = { token: 'integration-browser-' + randomUUID() };
  assert.equal((await api(app, pushRoute, 'PUT', jwt(), browser)).status, 503);
  await stop(app);
  app = await start({
    Push__Enabled: 'true',
    Push__AllowedOrigin: 'https://fieldline.online',
    // Prevent external Firebase calls while testing the API and durable outbox.
    GOOGLE_APPLICATION_CREDENTIALS: path.join(temporary, 'missing-firebase-credentials.json'),
  });
  await waitFor(async () => (await rabbit(`queues/${vhost}/${queue}`)).consumers === 1, 'push event consumer');
  for (const origin of ['https://old.trycloudflare.com', 'http://localhost:5173', 'https://fieldline.online.attacker.test', '']) {
    const response = await fetch(`${app.url}/api/notifications${pushRoute}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${jwt()}`, Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(browser),
    });
    assert.equal(response.status, 403);
  }
  console.log('PASS only the canonical domain can register push; old tunnels, localhost and lookalikes are rejected');
  assert.equal((await api(app, pushRoute, 'PUT', '', browser)).status, 401);
  assert.equal((await api(app, pushRoute, 'PUT', serviceToken, browser)).status, 403);
  assert.equal((await api(app, pushRoute, 'PUT', jwt(), { token: ' ' })).status, 400);
  const registered = await api(app, pushRoute, 'PUT', jwt(), browser);
  assert.equal(registered.status, 200);
  const { id: subscriptionId } = await registered.json();
  assert.equal((await (await api(app, pushRoute, 'PUT', jwt(), browser)).json()).id, subscriptionId);
  assert.equal((await api(app, `${pushRoute}/${subscriptionId}`, 'DELETE', otherToken)).status, 204);

  const manualPush = await api(app, '', 'POST', adminToken, {
    userId: adminId, title: 'Manual push notice', message: 'Manual notifications must enter the push outbox',
  });
  assert.equal(manualPush.status, 201);
  const { notificationId: manualPushId } = await manualPush.json();
  assert.equal(sql(`SELECT SubscriptionId FROM PushDeliveries WHERE NotificationId='${manualPushId}'`).toLowerCase(), subscriptionId);
  const unregisteredManual = await api(app, '', 'POST', adminToken, {
    userId: recipientId, title: 'Unregistered recipient', message: 'Inbox only when no browser is registered',
  });
  assert.equal(unregisteredManual.status, 201);
  const { notificationId: unregisteredManualId } = await unregisteredManual.json();
  assert.equal(Number(sql(`SELECT COUNT(*) FROM PushDeliveries WHERE NotificationId='${unregisteredManualId}'`)), 0);
  console.log('PASS manual notifications atomically queue push only for the recipient registered browsers');

  const pushAlert = event();
  await publish(pushAlert);
  await publish(pushAlert);
  await waitFor(() => emailSent(pushAlert.eventId), 'email delivery while Firebase is unavailable');
  const queuedForEvent = id => sql(`SELECT d.SubscriptionId FROM PushDeliveries d
    JOIN Notifications n ON d.NotificationId=n.Id WHERE n.SourceEventId='${id}'`).toLowerCase();
  assert.equal(queuedForEvent(pushAlert.eventId), subscriptionId);
  console.log('PASS authenticated browser registration and one push job per event while Firebase is unavailable');

  const rebound = await api(app, pushRoute, 'PUT', otherToken, browser);
  assert.equal(rebound.status, 200);
  const { id: replacementId } = await rebound.json();
  assert.notEqual(replacementId, subscriptionId);
  assert.equal(Number(sql(`SELECT COUNT(*) FROM PushSubscriptions WHERE Id='${subscriptionId}'`)), 0);
  const afterRebind = event();
  await publish(afterRebind);
  await waitFor(() => emailSent(afterRebind.eventId), 'new event after browser changes account');
  assert.equal(queuedForEvent(afterRebind.eventId), '');
  assert.equal((await api(app, `${pushRoute}/${replacementId}`, 'DELETE', otherToken)).status, 204);
  assert.equal(Number(sql(`SELECT COUNT(*) FROM PushSubscriptions WHERE Id='${replacementId}'`)), 0);
  console.log('PASS changing accounts detaches the old browser subscription and the owner can revoke it');

  const farmA = randomUUID();
  const farmB = randomUUID();
  const scopedUser = randomUUID();
  const otherFarmUser = randomUUID();
  directoryOverride = [
    { userId: adminId, role: 'ADMIN', email: 'not-an-email' },
    { userId: scopedUser, role: 'OPERATOR', email: 'scoped@noti.test' },
    { userId: otherFarmUser, role: 'OPERATOR', email: 'other-farm@noti.test' },
  ];
  assert.equal((await api(app, `/farms/${farmA}/recipients/${scopedUser}`, 'PUT', jwt(scopedUser, 'OPERATOR'))).status, 403);
  assert.equal((await api(app, `/farms/${farmA}/recipients/${scopedUser}`, 'PUT')).status, 204);
  assert.equal((await api(app, `/farms/${farmB}/recipients/${otherFarmUser}`, 'PUT')).status, 204);
  const scopedEvent = event('alert.created', { farmId: farmA });
  await Promise.all([publish(scopedEvent), publish(scopedEvent)]);
  await waitFor(() => emailSent(scopedEvent.eventId), 'farm-scoped email');
  assert.equal(Number(sql(`SELECT COUNT(*) FROM NotificationEmails WHERE EventId='${scopedEvent.eventId}'`)), 1);
  assert.equal(sql(`SELECT Recipient FROM NotificationEmails WHERE EventId='${scopedEvent.eventId}'`), 'scoped@noti.test');
  assert.equal(Number(sql(`SELECT COUNT(*) FROM Notifications WHERE SourceEventId='${scopedEvent.eventId}' AND UserId='${otherFarmUser}'`)), 0);
  console.log('PASS farm routing, ADMIN-only assignment, invalid recipient isolation and duplicate suppression');

  const scopedToken = jwt(scopedUser, 'OPERATOR');
  assert.equal((await api(app, '/email-preference', 'PUT', scopedToken, { enabled: false })).status, 200);
  const optedOut = event('alert.created', { farmId: farmA });
  await publish(optedOut);
  await waitFor(() => processed(optedOut.eventId), 'opted-out event persisted');
  assert.equal(Number(sql(`SELECT COUNT(*) FROM NotificationEmails WHERE EventId='${optedOut.eventId}'`)), 0);
  assert.equal(Number(sql(`SELECT COUNT(*) FROM Notifications WHERE SourceEventId='${optedOut.eventId}' AND UserId='${scopedUser}'`)), 1);
  assert.equal((await api(app, '/email-preference', 'GET', scopedToken).then(r => r.json())).enabled, false);
  const ownDeliveries = await api(app, '/email-deliveries', 'GET', scopedToken).then(r => r.json());
  assert.equal(ownDeliveries.length, 1);
  assert.equal(ownDeliveries[0].status, 'SMTP_ACCEPTED');
  assert.equal((await api(app, '/email-deliveries', 'GET', jwt(otherFarmUser, 'OPERATOR')).then(r => r.json())).length, 0);
  console.log('PASS per-user email opt-out preserves inbox and delivery history is private');

  assert.equal((await api(app, '/email-preference', 'PUT', scopedToken, { enabled: true })).status, 200);
  await api(app, `/farms/${farmA}/recipients/${scopedUser}`, 'DELETE');
  const unassigned = event('alert.created', { farmId: farmA });
  await publish(unassigned);
  await waitFor(() => processed(unassigned.eventId), 'revoked assignment event');
  assert.equal(Number(sql(`SELECT COUNT(*) FROM Notifications WHERE SourceEventId='${unassigned.eventId}' AND UserId='${scopedUser}'`)), 0);
  console.log('PASS removing farm assignment prevents subsequent delivery');
  directoryOverride = null;
  recipientCount = 1;
  lookupUnavailable = true;
  const lookupsBeforeFailure = lookupRequests;
  const delayedContext = event('alert.created', { missionId: randomUUID(), farmId: randomUUID(),
    message: 'Sensor SOIL_MOISTURE value 15.00 % is below minimum threshold [30.00, 80.00] at 2026-12-03T14:29:33Z' });
  await publish(delayedContext);
  await waitFor(() => lookupRequests > lookupsBeforeFailure, 'name lookup attempted');
  assert(!processed(delayedContext.eventId));
  assert.equal(Number(sql(`SELECT COUNT(*) FROM Notifications WHERE SourceEventId='${delayedContext.eventId}'`)), 0);
  lookupUnavailable = false;
  await waitFor(() => emailSent(delayedContext.eventId), 'name lookup retry recovers');
  assert(sql(`SELECT Body FROM NotificationEmails WHERE EventId='${delayedContext.eventId}'`).includes('15.00 %'));
  lookupMissing = true;
  const deletedContext = event('alert.created', { missionId: randomUUID(), farmId: randomUUID(),
    message: 'Sensor WATER_LEVEL value 2.50 cm is below minimum threshold [10.00, 20.00] at 2026-12-03T14:29:33Z' });
  await publish(deletedContext);
  await waitFor(() => emailSent(deletedContext.eventId), 'deleted context fallback');
  const missingBody = sql(`SELECT Body FROM NotificationEmails WHERE EventId='${deletedContext.eventId}'`);
  assert(missingBody.includes('2.50 cm') && missingBody.includes('Không còn thông tin nhiệm vụ')
    && missingBody.includes('Không còn thông tin trang trại'));
  assert(!missingBody.includes(deletedContext.payload.missionId) && !missingBody.includes(deletedContext.payload.farmId));
  console.log('PASS readable Vietnamese email, HTML escaping, configured URL, %/cm units, name retries and deleted-name fallback');
  console.log('All notification integration scenarios passed. SMTP messages remained in the local test sink.');
} finally {
  for (const app of applications) await stop(app);
  for (const socket of sockets) socket.destroy();
  await Promise.all([new Promise(resolve => auth.close(resolve)), new Promise(resolve => smtp.close(resolve))]);
  try { await rabbit(`vhosts/${vhost}`, 'DELETE'); } catch (error) { console.error(error.message); }
  for (const name of [database, freshDatabase]) {
    try { sql(`IF DB_ID('${name}') IS NOT NULL BEGIN ALTER DATABASE [${name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${name}]; END`, 'master'); }
    catch { console.error(`Could not remove test database ${name}`); }
  }
  rmSync(temporary, { recursive: true, force: true });
}
