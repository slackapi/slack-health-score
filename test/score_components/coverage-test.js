import assert from 'node:assert';
import { beforeEach, describe, it, mock } from 'node:test';
import cov from '../../src/score_components/coverage.js';

describe('score component: code coverage', () => {
  let mockFetch;
  let mockCore;
  let mockGithub;
  let mockGetSHA;

  beforeEach(() => {
    mockFetch = mock.fn();

    mockCore = {
      debug: mock.fn(),
      error: mock.fn(),
      getInput: mock.fn(),
      info: mock.fn(),
      warning: mock.fn(),
    };

    mockGithub = {
      context: {
        eventName: 'pull_request',
        payload: { after: 'abcd1234' },
        repo: { owner: 'slackapi', repo: 'slack-health-score' },
      },
    };

    mockGetSHA = mock.fn(() => 'abcd1234');
  });

  it('should export a function', () => {
    assert.equal(typeof cov, 'function');
  });

  it('should return 0 if no `codecov_token` input provided', async () => {
    mockCore.getInput.mock.mockImplementation(() => '');
    const res = await cov(mockCore, mockGithub, mockFetch, mockGetSHA);
    assert.equal(res, 0);
  });

  it('should return total number of missed lines from a successful codecov API response', async () => {
    mockCore.getInput.mock.mockImplementation((key) => {
      if (key === 'codecov_token') return 'abcd1234';
      return '';
    });
    mockFetch.mock.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            totals: {
              misses: 1337,
            },
          }),
      }),
    );
    const res = await cov(mockCore, mockGithub, mockFetch, mockGetSHA);
    assert.equal(res, 1337);
    assert.equal(mockFetch.mock.callCount(), 1);
    assert.deepEqual(mockFetch.mock.calls[0].arguments, [
      'https://api.codecov.io/api/v2/github/slackapi/repos/slack-health-score/commits/abcd1234/',
      { headers: { Authorization: 'Bearer abcd1234' } },
    ]);
  });

  it('should log an error and return 0 when the codecov API responds with an error status', async () => {
    mockCore.getInput.mock.mockImplementation((key) => {
      if (key === 'codecov_token') return 'abcd1234';
      return '';
    });
    mockFetch.mock.mockImplementation(() =>
      Promise.resolve({
        ok: false,
        status: 401,
        text: () => Promise.resolve('{"detail":"Invalid token."}'),
      }),
    );
    const res = await cov(mockCore, mockGithub, mockFetch, mockGetSHA);
    assert.equal(res, 0);
    assert.equal(mockFetch.mock.callCount(), 1);
    assert.ok(
      mockCore.error.mock.calls.some(
        (c) => c.arguments[0] === 'Failed to retrieve codecov commits',
      ),
    );
    assert.ok(
      mockCore.error.mock.calls.some(
        (c) =>
          c.arguments[0]?.message ===
          'Codecov API responded with 401: {"detail":"Invalid token."}',
      ),
    );
  });

  it('should return 0 without logging the token when the codecov API request rejects', async () => {
    mockCore.getInput.mock.mockImplementation((key) => {
      if (key === 'codecov_token') return 'example-codecov-token';
      return '';
    });
    mockFetch.mock.mockImplementation(() =>
      Promise.reject(new TypeError('fetch failed')),
    );
    const res = await cov(mockCore, mockGithub, mockFetch, mockGetSHA);
    assert.equal(res, 0);
    assert.equal(mockFetch.mock.callCount(), 1);
    assert.ok(
      mockCore.error.mock.calls.some(
        (c) => c.arguments[0] === 'Failed to retrieve codecov commits',
      ),
    );
    const logged = [
      mockCore.debug,
      mockCore.error,
      mockCore.info,
      mockCore.warning,
    ]
      .flatMap((fn) => fn.mock.calls.flatMap((c) => c.arguments))
      .map((arg) => (arg instanceof Error ? `${arg.stack}` : String(arg)))
      .join('\n');
    assert.ok(!logged.includes('example-codecov-token'));
  });

  describe('retry, delay and timeout-error behaviour/inputs', () => {
    it('should default to 10 max attempts if invalid codecov_max_attempts provided', async () => {
      mockCore.getInput.mock.mockImplementation((key) => {
        const inputs = {
          codecov_token: 'abcd1234',
          codecov_max_attempts: '-1',
          codecov_retry_delay: '10',
        };
        return inputs[key] ?? '';
      });
      let callCount = 0;
      mockFetch.mock.mockImplementation(() => {
        callCount++;
        if (callCount === 10) {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve({ totals: { misses: 42 } }),
          });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
      });
      const res = await cov(mockCore, mockGithub, mockFetch, mockGetSHA);
      assert.strictEqual(res, 42);
    });

    it('should retry fetching with configured delay', async (t) => {
      mockCore.getInput.mock.mockImplementation((key) => {
        const inputs = {
          codecov_token: 'abcd1234',
          codecov_max_attempts: '2',
          codecov_retry_delay: '10',
        };
        return inputs[key] ?? '';
      });
      let callCount = 0;
      mockFetch.mock.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ totals: { misses: 42 } }),
        });
      });

      const setTimeout = t.mock.method(globalThis, 'setTimeout', (callback) =>
        callback(),
      );
      const res = await cov(mockCore, mockGithub, mockFetch, mockGetSHA);
      assert.equal(res, 42);
      assert.equal(mockFetch.mock.callCount(), 2);
      assert.equal(setTimeout.mock.callCount(), 1);
      assert.equal(setTimeout.mock.calls[0].arguments[1], 10);
    });

    it('should retry fetching not exceeding configured attempts', async () => {
      mockCore.getInput.mock.mockImplementation((key) => {
        const inputs = {
          codecov_token: 'abcd1234',
          codecov_max_attempts: '1',
          codecov_retry_delay: '10',
        };
        return inputs[key] ?? '';
      });
      let callCount = 0;
      mockFetch.mock.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        }
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ totals: { misses: 42 } }),
        });
      });

      const res = await cov(mockCore, mockGithub, mockFetch, mockGetSHA);
      assert.equal(res, 0);
      assert.equal(mockFetch.mock.callCount(), 1);
      assert.ok(
        mockCore.warning.mock.calls.some((c) =>
          c.arguments[0].includes('Reached maximum attempts'),
        ),
      );
    });

    it('should call actions/core.error if `codecov_treat_timeout_as_error` set to true and `codecov_max_attempts` exceeded', async () => {
      mockCore.getInput.mock.mockImplementation((key) => {
        const inputs = {
          codecov_token: 'abcd1234',
          codecov_max_attempts: '1',
          codecov_retry_delay: '10',
          codecov_treat_timeout_as_error: 'true',
        };
        return inputs[key] ?? '';
      });
      mockFetch.mock.mockImplementation(() =>
        Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
      );

      await cov(mockCore, mockGithub, mockFetch, mockGetSHA);
      assert.ok(
        mockCore.error.mock.calls.some((c) =>
          c.arguments[0].includes('Reached maximum attempts'),
        ),
      );
    });
  });
});
