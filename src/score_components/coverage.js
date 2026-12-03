/**
 * @description Retrieves code coverage data from Codecov API
 * @param {import('@actions/core')} core `@actions/core` GitHub Actions core helper utility
 * @param {import('@actions/github')} github `@actions/github` GitHub Actions core helper utility
 * @param {typeof globalThis.fetch} fetch Fetch function for Codecov API requests
 * @param {import('../get-sha.js')} getSHA Function to get commit SHA
 * @returns {Promise<number>} Number of uncovered lines of code, or 0 in the case of no codecov token specified
 */
export default async function retrieveCodeCoverage(
  core,
  github,
  fetch,
  getSHA,
) {
  // See if we can get a coverage overview for this commit from codecov
  const codecovToken = core.getInput('codecov_token');
  const maxAttempts =
    Number.parseInt(core.getInput('codecov_max_attempts'), 10) > 0
      ? Number.parseInt(core.getInput('codecov_max_attempts'), 10)
      : 10;
  const retryDelay =
    Number.parseInt(core.getInput('codecov_retry_delay'), 10) || 10000;
  const treatTimeoutAsError =
    core.getInput('codecov_treat_timeout_as_error') === 'true';

  let misses = 0;
  let attempts = 1;

  if (codecovToken) {
    const ctx = github.context;
    const sha = getSHA(core, github);
    const url = `https://api.codecov.io/api/v2/github/${encodeURIComponent(ctx.repo.owner)}/repos/${encodeURIComponent(ctx.repo.repo)}/commits/${encodeURIComponent(sha)}/`;
    while (attempts <= maxAttempts) {
      try {
        core.info('Pinging codecov API for coverage data...');
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${codecovToken}` },
        });
        if (!response.ok) {
          throw new Error(
            `Codecov API responded with ${response.status}: ${await response.text()}`,
          );
        }
        const commit = await response.json();
        core.debug(`codecov api response: ${JSON.stringify(commit, null, 2)}`);
        if (commit) {
          if (commit.totals?.misses) {
            misses = commit.totals.misses;
            core.info(`${misses} uncovered lines according to codecov`);
            break;
          }
          core.info(
            'codecov response data present but missing totals, delaying',
          );
          // if totals are missing, probably codecov has not compiled the coverage info yet; delay and try again.
          attempts += 1;
          await sleep(retryDelay);
        } else {
          core.info('codecov response data missing, delaying');
          // if totals are missing, probably codecov has not compiled the coverage info yet; delay and try again.
          attempts += 1;
          await sleep(retryDelay);
        }
      } catch (e) {
        core.error('Failed to retrieve codecov commits');
        core.error(e);
        break;
      }
    }
    if (attempts > maxAttempts) {
      const message = `Reached maximum attempts (${maxAttempts}) without retrieving coverage data.`;
      if (treatTimeoutAsError) {
        core.error(message);
      } else {
        core.warning(message);
      }
    }
  } else {
    core.info('No codecov token provided, skipping coverage retrieval.');
  }
  return misses;
}

function sleep(ms) {
  return new Promise((res) => {
    setTimeout(res, ms);
  });
}
