/**
 * Copyright (C) 2019-2026  The Software Heritage developers
 * See the AUTHORS file at the top-level directory of this distribution
 * License: GNU Affero General Public License version 3, or any later version
 * See top-level LICENSE file for more information
 */

const axios = require('axios');
const {execFileSync} = require('child_process');
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const cypressSplit = require('cypress-split');
const webpackPreprocessor = require('@cypress/webpack-batteries-included-preprocessor');

const emailPath = '/tmp/swh/mails';

let buildId = process.env.CYPRESS_PARALLEL_BUILD_ID;
if (buildId === undefined) {
  buildId = '';
}

async function httpGet(url) {
  const response = await axios.get(url);
  return response.data;
}

async function getMetadataForOrigin(originUrl, baseUrl) {
  const originVisitsApiUrl = `${baseUrl}/api/1/origin/${originUrl}/visits`;
  const originVisits = await httpGet(originVisitsApiUrl);
  const lastVisit = originVisits[0];
  const snapshotApiUrl = `${baseUrl}/api/1/snapshot/${lastVisit.snapshot}`;
  const lastOriginSnapshot = await httpGet(snapshotApiUrl);
  let revision = lastOriginSnapshot.branches.HEAD.target;
  if (lastOriginSnapshot.branches.HEAD.target_type === 'alias') {
    revision = lastOriginSnapshot.branches[revision].target;
  }
  const revisionApiUrl = `${baseUrl}/api/1/revision/${revision}`;
  const lastOriginHeadRevision = await httpGet(revisionApiUrl);
  return {
    'directory': lastOriginHeadRevision.directory,
    'revision': lastOriginHeadRevision.id,
    'snapshot': lastOriginSnapshot.id,
  };
};

function getDatabase() {
  const db = new sqlite3.Database(`./swh-web-test${buildId}.sqlite3`);
  // to prevent "database is locked" error when running tests
  db.configure('busyTimeout', 20000);
  db.exec('PRAGMA journal_mode = WAL;');
  return db;
}

function getWebpackOptions() {
  const options = webpackPreprocessor.getFullWebpackOptions();
  options.resolve.fallback.util = require.resolve('util');
  options.resolve.fallback.http = require.resolve('stream-http');
  options.resolve.fallback.https = require.resolve('https-browserify');
  return options;
}

module.exports = (on, config) => {
  require('@cypress/code-coverage/task')(on, config);
  cypressSplit(on, config);
  // produce JSON files prior launching browser in order to dynamically generate tests
  on('before:browser:launch', function(browser, launchOptions) {
    return new Promise((resolve) => {
      const p1 = axios.get(`${config.baseUrl}/tests/data/content/code/extensions/`);
      const p2 = axios.get(`${config.baseUrl}/tests/data/content/code/filenames/`);
      Promise.all([p1, p2])
        .then(function(responses) {
          fs.writeFileSync('cypress/fixtures/source-file-extensions.json', JSON.stringify(responses[0].data));
          fs.writeFileSync('cypress/fixtures/source-file-names.json', JSON.stringify(responses[1].data));
          resolve();
        });
    });
  });
  on('file:preprocessor', webpackPreprocessor({
    webpackOptions: getWebpackOptions(),
  }));
  on('task', {
    getSwhTestsData: async() => {
      if (!global.swhTestsData) {
        const swhTestsData = {};
        swhTestsData.unarchivedRepo = {
          url: 'https://github.com/SoftwareHeritage/swh-web',
          type: 'git',
          revision: '7bf1b2f489f16253527807baead7957ca9e8adde',
          snapshot: 'd9829223095de4bb529790de8ba4e4813e38672d',
          rootDirectory: '7d887d96c0047a77e2e8c4ee9bb1528463677663',
          content: [{
            sha1git: 'b203ec39300e5b7e97b6e20986183cbd0b797859',
          }],
        };

        swhTestsData.origin = [{
          url: 'https://github.com/memononen/libtess2',
          type: 'git',
          content: [{
            path: 'Source/tess.h',
            sha1Git: '30fda27bc2833697ebb7df1fa4be4ce6a6f4c27d',
          }, {
            path: 'premake4.lua',
            sha1Git: '69533c9ced466499003812edfb4e3d82558a5594',
          }],
          directory: [{
            path: 'Source',
            id: 'cd19126d815470b28919d64b2a8e6a3e37f900dd',
          }],
          revisions: [],
          invalidSubDir: 'Source1',
        }, {
          url: 'https://github.com/wcoder/highlightjs-line-numbers.js',
          type: 'git',
          content: [{
            path: 'src/highlightjs-line-numbers.js',
            sha1Git: 'b2613ff021265c651e06a8ce3845bf03d033172d',
          }],
          directory: [],
          revisions: ['1c480a4573d2a003fc2630c21c2b25829de49972'],
          release: {
            name: 'v2.6.0',
            id: '6877028d6e5412780517d0bfa81f07f6c51abb41',
            directory: '5b61d50ef35ca9a4618a3572bde947b8cccf71ad',
          },
        }];

        for (const origin of swhTestsData.origin) {

          const metadata = await getMetadataForOrigin(origin.url, config.baseUrl);
          const directoryApiUrl = `${config.baseUrl}/api/1/directory/${metadata.directory}`;

          origin.dirContent = await httpGet(directoryApiUrl);
          origin.rootDirectory = metadata.directory;
          origin.revisions.push(metadata.revision);
          origin.snapshot = metadata.snapshot;

          for (const content of origin.content) {

            const contentPathApiUrl = `${config.baseUrl}/api/1/directory/${origin.rootDirectory}/${content.path}`;
            const contentMetaData = await httpGet(contentPathApiUrl);

            content.name = contentMetaData.name.split('/').slice(-1)[0];
            content.sha1git = contentMetaData.target;
            content.directory = contentMetaData.dir_id;

            const rawFileUrl = `${config.baseUrl}/browse/content/sha1_git:${content.sha1git}/raw/?filename=${content.name}`;
            const fileText = await httpGet(rawFileUrl);
            const fileLines = fileText.split('\n');
            content.numberLines = fileLines.length;

            if (!fileLines[content.numberLines - 1]) {
              // If last line is empty its not shown
              content.numberLines -= 1;
            }
          }
        }
        global.swhTestsData = swhTestsData;
      }
      return global.swhTestsData;
    },
    'db:user_mailmap:delete': () => {
      const db = getDatabase();
      db.serialize(function() {
        db.run('DELETE FROM user_mailmap');
        db.run('DELETE FROM user_mailmap_event');
      });
      db.close();
      return true;
    },
    'db:user_mailmap:mark_processed': () => {
      const db = getDatabase();
      db.serialize(function() {
        db.run('UPDATE user_mailmap SET mailmap_last_processing_date=datetime("now", "+1 hour")');
      });
      db.close();
      return true;
    },
    'db:add_forge_now:delete': () => {
      const db = getDatabase();
      db.serialize(function() {
        db.run('DELETE FROM add_forge_request_history');
        db.run('DELETE FROM sqlite_sequence WHERE name="add_forge_request_history"');
      });
      db.serialize(function() {
        db.run('DELETE FROM add_forge_request');
        db.run('DELETE FROM sqlite_sequence WHERE name="add_forge_request"');
      });
      db.serialize(function() {
        db.run('DELETE FROM forge_contact_email');
        db.run('DELETE FROM sqlite_sequence WHERE name="forge_contact_email"');
      });
      db.serialize(function() {
        db.run('DELETE FROM forge_contact_url');
        db.run('DELETE FROM sqlite_sequence WHERE name="forge_contact_url"');
      });
      db.close();
      return true;
    },
    processAddForgeNowInboundEmail(emailSrc) {
      try {
        execFileSync('django-admin',
                     ['process_inbound_email', '--settings=swh.web.settings.cypress'],
                     {input: emailSrc});
        return true;
      } catch (_) {
        return false;
      }
    },
    /**
     * Finds the first email in `emailPath` matching filters
     * @param {*} param0 an object containing mail filters: subject, recipient
     * @returns {string} the first matching mail content
     */
    findEmail({subject, recipient}) {
      for (const fileName of fs.readdirSync(emailPath)) {
        // if multiple emails are sent by django at the same time they are stored in
        // a single file separated by 80 dashes
        const messages = fs.readFileSync(path.join(emailPath, fileName), 'utf8');
        for (const message of messages.split('-'.repeat(79))) {
          if (message.includes(`Subject: ${subject}`) && message.includes(`To: ${recipient}`)) {
            return message;
          }
        }
      }
    },
    /**
     * Deletes all files found in `emailPath`
     * @returns {bool} true
     */
    cleanupEmails() {
      if (!fs.existsSync(emailPath)) {
        fs.mkdirSync(emailPath, {recursive: true});
        return true;
      }
      fs.readdirSync(emailPath).forEach((fileName) => {
        fs.unlinkSync(path.join(emailPath, fileName));
      });
      return true;
    },
    accessibilityChecker: require('cypress-accessibility-checker/plugin'),
  });
  return config;
};
