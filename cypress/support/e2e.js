/**
 * Copyright (C) 2019-2026  The Software Heritage developers
 * See the AUTHORS file at the top-level directory of this distribution
 * License: GNU Affero General Public License version 3, or any later version
 * See top-level LICENSE file for more information
 */

import '@cypress/code-coverage/support';
import 'cypress-hmr-restarter';
import 'cypress-accessibility-checker';
import 'cypress-axe';
import 'cypress-iframe';

Cypress.Screenshot.defaults({
  screenshotOnRunFailure: false,
});

Cypress.Commands.add('xhrShouldBeCalled', (alias, timesCalled) => {
  const testRoutes = cy.state('routes');
  const aliasRoute = Cypress._.find(testRoutes, {alias});
  expect(Object.keys(aliasRoute.requests || {})).to.have.length(timesCalled);
});

function loginUser(username, password) {
  const url = '/login/';
  return cy.request({
    url: url,
    method: 'GET',
  }).then(() => {
    cy.getCookie('sessionid').should('not.exist');
    cy.getCookie('csrftoken').its('value').then((token) => {
      cy.request({
        url: url,
        method: 'POST',
        form: true,
        followRedirect: false,
        body: {
          username: username,
          password: password,
          csrfmiddlewaretoken: token,
        },
      }).then(() => {
        cy.getCookie('sessionid').should('exist');
        return cy.getCookie('csrftoken').its('value');
      });
    });
  });
}

Cypress.Commands.add('adminLogin', () => {
  return loginUser('admin', 'admin');
});

Cypress.Commands.add('userLogin', () => {
  return loginUser('user', 'user');
});

Cypress.Commands.add('user2Login', () => {
  return loginUser('user2', 'user2');
});

Cypress.Commands.add('ambassadorLogin', () => {
  return loginUser('ambassador', 'ambassador');
});

Cypress.Commands.add('depositLogin', () => {
  return loginUser('deposit', 'deposit');
});

Cypress.Commands.add('addForgeModeratorLogin', () => {
  return loginUser('add-forge-moderator', 'add-forge-moderator');
});

Cypress.Commands.add('alterSupportLogin', () => {
  return loginUser('alter-support', 'alter-support');
});

function mockCostlyRequests() {
  cy.intercept('https://status.example.org/**', {
    body: {
      'result': {
        'status': [
          {
            'id': '5f7c4c567f50b304c1e7bd5f',
            'name': 'Save Code Now',
            'updated': '2020-11-30T13:51:21.151Z',
            'status': 'Operational',
            'status_code': 100,
          },
        ],
      },
    }}).as('swhPlatformStatus');

  cy.intercept('/coverage', {
    body: '',
  }).as('swhCoverageWidget');
}
Cypress.Commands.add('mailmapAdminLogin', () => {
  return loginUser('mailmap-admin', 'mailmap-admin');
});

before(function() {

  mockCostlyRequests();

  cy.task('getSwhTestsData').then(testsData => {
    Object.assign(this, testsData);
  });

  cy.intercept('/jsreverse/').as('jsReverse');

  cy.visit('/');
  cy.wait('@jsReverse');
  cy.window().its('Urls').then(Urls => {
    this.Urls = Urls;
  });
});

beforeEach(function() {
  mockCostlyRequests();
  // intercept xhr failures (e.g. failed internal API calls)
  cy.intercept('**', request => {
    request.on('response', function(response) {
      // expect(response.statusCode).is.lessThan(500); is a bit too verbose
      const statusCode = response.statusCode;
      const url = request.url;
      if (statusCode >= 500) {
        throw new Error(`${url} returned a ${statusCode} http status code`);
      }
    });
  });
});

Cypress.Commands.overwrite('type', (originalFn, subject, text, options = {}) => {
  options.delay = options.delay || 0;
  options.force = options.force || true;
  return originalFn(subject, text, options);
});

// Override visit command to allow disabling javascript,
// adapted from https://github.com/cypress-io/cypress/issues/1611
Cypress.Commands.overwrite('visit', (orig, url, options = {}) => {
  const parentDocument = cy.state('window').parent.document;
  // get iframe where tested page is rendered
  const iframe = parentDocument.querySelector('.aut-iframe');
  if (options.script === false) {
    // set sandbox attribute to disable javascript
    iframe.sandbox = 'allow-forms allow-same-origin';
  } else {
    // In case it was added by a visit before, the attribute has to be removed from the iframe
    iframe.removeAttribute('sandbox');
  }
  return orig(url, options);
});

Cypress.Commands.add('typeVerify', { prevSubject: 'element' }, (subject, value, options = {}) => {
  return cy.wrap(subject)
           .clear()
           .type(value, options)
           .should('have.value', value);
});

Cypress.on('window:before:load', (win) => {
  win.swhAcceptDomains = ['example', 'example.com', 'example.net', 'example.org'];
});
