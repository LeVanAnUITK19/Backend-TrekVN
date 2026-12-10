const { EventEmitter } = require('events');

jest.mock('amqplib', () => ({ connect: jest.fn() }));
jest.mock('../../src/config/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const makeConnection = () => {
  const connection = new EventEmitter();
  const channel = new EventEmitter();
  for (const method of ['assertExchange', 'assertQueue', 'bindQueue', 'consume']) {
    channel[method] = jest.fn().mockResolvedValue(undefined);
  }
  channel.prefetch = jest.fn();
  channel.close = jest.fn().mockResolvedValue(undefined);
  connection.createChannel = jest.fn().mockResolvedValue(channel);
  let closed = false;
  connection.close = jest.fn(async () => {
    if (!closed) { closed = true; connection.emit('close'); }
  });
  return { connection, channel };
};

let consumer;
let connect;
beforeEach(() => {
  jest.useFakeTimers();
  jest.resetModules();
  process.env.RABBITMQ_ENABLED = 'true';
  connect = require('amqplib').connect;
  consumer = require('../../src/events/consumers/trekking.consumer');
});
afterEach(async () => {
  await consumer.close();
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.clearAllMocks();
  process.env.RABBITMQ_ENABLED = 'false';
});

test('reconnects and resumes consuming after an AMQP connection aborts', async () => {
  const first = makeConnection();
  const second = makeConnection();
  connect.mockResolvedValueOnce(first.connection).mockResolvedValueOnce(second.connection);

  await consumer.start();
  expect(first.channel.consume).toHaveBeenCalledTimes(1);
  first.connection.emit('error', new Error('ECONNABORTED'));
  await jest.advanceTimersByTimeAsync(10000);

  expect(connect).toHaveBeenCalledTimes(2);
  expect(second.channel.consume).toHaveBeenCalledWith('trekking.service.events', expect.any(Function));
});

test('stops a pending reconnect during graceful shutdown', async () => {
  const first = makeConnection();
  connect.mockResolvedValue(first.connection);
  await consumer.start();
  first.connection.emit('close');
  await consumer.close();
  await jest.advanceTimersByTimeAsync(10000);
  expect(connect).toHaveBeenCalledTimes(1);
});
