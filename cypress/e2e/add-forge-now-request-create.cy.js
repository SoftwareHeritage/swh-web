/**
 * Copyright (C) 2022-2026  The Software Heritage developers
 * See the AUTHORS file at the top-level directory of this distribution
 * License: GNU Affero General Public License version 3, or any later version
 * See top-level LICENSE file for more information
 */

function populateForm(type, url, contact, email, contact_url, consent, comment, add = true) {
  cy.get('#swh-input-forge-type').select(type);
  if (url) {
    cy.get('#swh-input-forge-url').clear().type(url);
  }
  if (add) {
    if (contact || email) cy.get('#swh-add-forge-contact-email').click();
    if (contact_url) cy.get('#swh-add-forge-contact-url').click();
  }
  if (contact) {
    cy.get('[name="forge_contact_name"]').first().clear().type(contact);
  }
  if (email) {
    cy.get('[name="forge_contact_email"]').first().clear().type(email);
  }
  if (contact_url) {
    cy.get('[name="forge_contact_url"]').first().clear().type(contact_url);
  }
  if (comment) {
    cy.get('#swh-input-forge-comment').clear().type(comment);
  }
  if (consent === 'on') {
    cy.get('#swh-input-consent-check').check();
  } else {
    cy.get('#swh-input-consent-check').uncheck();
  }
}

function submitForm(testEnv, noJs = false, double = false) {
  if (noJs) {
    cy.intercept('POST', testEnv.Urls.forge_add_create() + '**')
      .as('addForgeRequestCreate');
  } else {
    cy.intercept('POST', testEnv.Urls.api_1_add_forge_request_create() + '**')
      .as('addForgeRequestCreate');
  }
  if (double) {
    // Invoke clicks via JavaScript since Cypress clicks get delayed and
    // by then any buttons disabled during submit will be enabled again.
    // If screenshots are added then the timing changes cause failure.
    // This option is for testing race conditions during submission.
    cy.get('#swh-input-form-submit').invoke('click').invoke('click');
  } else {
    cy.get('#swh-input-form-submit').click();
  }
  cy.get('#requestCreateForm').then($form => {
    if ($form[0].checkValidity()) {
      cy.wait('@addForgeRequestCreate');
    }
  });
}

function initTest(testEnv) {
  testEnv.addForgeNowUrl = testEnv.Urls.forge_add_create();
  testEnv.addForgeRequestsListUrl = testEnv.Urls.forge_add_list();
  testEnv.listAddForgeRequestsUrl = testEnv.Urls.add_forge_request_list_datatables();
  cy.intercept(testEnv.listAddForgeRequestsUrl + '**')
      .as('addForgeRequestsList');
}

describe('Browse requests list tests', function() {
  beforeEach(function() {
    initTest(this);
  });

  it('should not show user requests filter checkbox for anonymous users', function() {
    cy.visit(this.addForgeNowUrl);
    cy.get('#swh-add-forge-requests-list-tab').click();
    cy.get('#swh-add-forge-user-filter').should('not.exist');
  });

  it('should show user requests filter checkbox for authenticated users', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);
    cy.get('#swh-add-forge-requests-list-tab').click();
    cy.get('#swh-add-forge-user-filter').should('exist').should('not.be.checked');
  });

  it('should only display user requests when filter is activated', function() {
    // Clean up previous state
    cy.task('db:add_forge_now:delete');
    // 'user2' logs in and create requests
    cy.user2Login();
    cy.visit(this.addForgeNowUrl);

    // Disable checking if the example GitLab has public repos
    cy.get('#swh-input-forge-validate').invoke('val', 'off');

    // create requests for the user 'user'
    populateForm('gitlab', 'https://gitlab.example.org/', 'admin', 'admin@example.org', 'https://contact.example.org/', 'on', '');
    submitForm(this);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');

    // user requests filter checkbox should be in the DOM
    cy.get('#swh-add-forge-requests-list-tab').click();
    cy.get('#swh-add-forge-user-filter').should('exist');
    cy.get('#swh-add-forge-user-filter').check({force: true});
    cy.get('#swh-add-forge-user-filter').should('be.checked');

    // check unfiltered user requests
    cy.get('tbody tr').then(rows => {
      expect(rows.length).to.eq(1);
    });

    // user1 logout
    cy.contains('logout').click();

    // user logs in
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);

    populateForm('gitea', 'https://gitea.example.org/', 'admin', 'admin@example.org', 'https://contact.example.org/', 'on', '');
    submitForm(this);
    populateForm('cgit', 'https://cgit.example.org/', 'admin', 'admin@example.org', 'https://contact.example.org/', 'on', '', false);
    submitForm(this);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');

    // user requests filter checkbox should be in the DOM
    cy.get('#swh-add-forge-requests-list-tab').click();
    cy.get('#swh-add-forge-user-filter').should('exist');

    cy.wait('@addForgeRequestsList');
    // ensure datatable got rendered
    cy.wait(100);

    // check unfiltered user requests
    cy.get('tbody tr').then(rows => {
      expect(rows.length).to.eq(3);
    });

    // activate filter
    cy.get('#swh-add-forge-user-filter').check({force: true});
    cy.get('#swh-add-forge-user-filter').should('be.checked');

    cy.wait('@addForgeRequestsList');
    // ensure datatable got rendered
    cy.wait(100);

    // check filtered user requests
    cy.get('tbody tr').then(rows => {
      expect(rows.length).to.eq(2);
    });

    cy.get('#swh-add-forge-user-filter')
      .uncheck({force: true});

    cy.wait('@addForgeRequestsList');
    // ensure datatable got rendered
    cy.wait(100);

    // Users now sees everything
    cy.get('tbody tr').then(rows => {
      expect(rows.length).to.eq(2 + 1);
    });
  });

  it('should display search link when first forge origin has been loaded', function() {
    const forgeUrl = 'https://cgit.example.org/';
    cy.intercept(this.listAddForgeRequestsUrl + '**', {body: {
      'recordsTotal': 1,
      'draw': 1,
      'recordsFiltered': 1,
      'data': [
        {
          'id': 1,
          'inbound_email_address': 'add-forge-now+15.yPalKD34nGJ-FYHwKXdmPQVkQ2c@example.org',
          'status': 'FIRST_ORIGIN_LOADED',
          'submission_date': '2022-09-22T05:31:47.566000Z',
          'submitter_name': 'johndoe',
          'submitter_email': 'johndoe@example.org',
          'submitter_forward_username': true,
          'forge_type': 'cgit',
          'forge_url': forgeUrl,
          'forge_contact_email': 'admin@example.org',
          'forge_contact_name': 'Admin',
          'last_modified_date': '2022-09-22T05:31:47.576000Z',
          'issue_id': null,
        },
      ],
    }}).as('addForgeRequestsList');

    cy.visit(this.addForgeNowUrl);

    cy.get('#swh-add-forge-requests-list-tab').click();

    cy.wait('@addForgeRequestsList');

    let originsSearchUrl = `${this.Urls.browse_search()}?q=${encodeURIComponent(forgeUrl)}`;
    originsSearchUrl += '&with_visit=true&with_content=true';

    cy.get('.swh-search-forge-origins')
      .should('have.attr', 'href', originsSearchUrl);

  });

});

describe('Test add-forge-request creation', function() {
  beforeEach(function() {
    initTest(this);
  });

  it('should show all the tabs for every user', function() {
    cy.visit(this.addForgeNowUrl);

    cy.get('#swh-add-forge-tab')
      .should('have.class', 'nav-link');

    cy.get('#swh-add-forge-requests-list-tab')
      .should('have.class', 'nav-link');

    cy.get('#swh-add-forge-requests-help-tab')
      .should('have.class', 'nav-link');
  });

  it('should show create forge tab by default', function() {
    cy.visit(this.addForgeNowUrl);

    cy.get('#swh-add-forge-tab')
      .should('have.class', 'active');

    cy.get('#swh-add-forge-requests-list-tab')
      .should('not.have.class', 'active');
  });

  it('should show login link for anonymous user', function() {
    cy.visit(this.addForgeNowUrl);

    cy.get('#loginLink')
      .should('be.visible')
      .should('contain', 'log in');
  });

  it('should bring back after login', function() {
    cy.visit(this.addForgeNowUrl);

    cy.get('#loginLink')
      .should('have.attr', 'href')
      .and('include', `${this.Urls.login()}?next=${this.Urls.forge_add_create()}`);
  });

  it('should change tabs on click', function() {
    cy.visit(this.addForgeNowUrl);

    cy.get('#swh-add-forge-requests-list-tab').click();
    cy.get('#swh-add-forge-tab')
      .should('not.have.class', 'active');
    cy.get('#swh-add-forge-requests-list-tab')
      .should('have.class', 'active');
    cy.get('#swh-add-forge-requests-help-tab')
      .should('not.have.class', 'active');
    cy.url()
      .should('include', `${this.Urls.forge_add_list()}`);
    cy.get('.swh-add-forge-now-item')
      .should('have.class', 'active');

    cy.get('#swh-add-forge-requests-help-tab').click();
    cy.get('#swh-add-forge-tab')
      .should('not.have.class', 'active');
    cy.get('#swh-add-forge-requests-list-tab')
      .should('not.have.class', 'active');
    cy.get('#swh-add-forge-requests-help-tab')
      .should('have.class', 'active');
    cy.url()
      .should('include', `${this.Urls.forge_add_help()}`);
    cy.get('.swh-add-forge-now-item')
      .should('have.class', 'active');

    cy.get('#swh-add-forge-tab').click();
    cy.get('#swh-add-forge-tab')
      .should('have.class', 'active');
    cy.get('#swh-add-forge-requests-list-tab')
      .should('not.have.class', 'active');
    cy.get('#swh-add-forge-requests-help-tab')
      .should('not.have.class', 'active');
    cy.url()
      .should('include', `${this.Urls.forge_add_create()}`);
    cy.get('.swh-add-forge-now-item')
      .should('have.class', 'active');
  });

  it('should show create form elements to authenticated user', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);

    cy.get('#swh-input-forge-type')
      .should('be.visible');

    cy.get('#swh-input-forge-url')
      .should('be.visible');

    cy.get('#swh-add-forge-contact-email')
      .should('be.visible')
      .click();

    cy.get('#swh-add-forge-contact-url')
      .should('be.visible')
      .click();

    cy.get('[name="forge_contact_name"]')
      .should('be.visible')
      .should('not.have.attr', 'required');

    cy.get('[name="forge_contact_email"]')
      .should('be.visible')
      .should('have.attr', 'required');

    cy.get('[name="forge_contact_url"]')
      .should('be.visible')
      .should('have.attr', 'required');

    cy.get('#swh-input-consent-check')
      .should('be.visible');

    cy.get('#swh-input-forge-comment')
      .should('be.visible');

    cy.get('#swh-input-form-submit')
      .should('be.visible');
  });

  it('should show browse requests table for every user', function() {
    // testing only for anonymous
    cy.visit(this.addForgeNowUrl);

    cy.get('#swh-add-forge-requests-list-tab').click();
    cy.get('#add-forge-request-browse')
      .should('be.visible');

    cy.get('#loginLink')
      .should('not.exist');
  });

  it('should update browse list on successful submission', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);
    populateForm('bitbucket', 'https://gitlab.example.com/', 'test', 'test@example.com', 'https://contact.example.com/', 'on', 'test comment');
    submitForm(this);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');

    // click the link to the list in the form footer
    cy.get('#swh-show-forge-add-requests-list').click();

    cy.wait('@addForgeRequestsList');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'gitlab.example.com');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'Pending');
  });

  it('should accept SmolNet forge contact URLs', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);
    populateForm('stagit', 'https://stagit.smolnet.example.org/', 'test', 'test@example.com', 'gemini://gemini.example.org/contact', 'on', 'test comment');

    cy.get('[name="forge_contact_url"]')
      .siblings('.invalid-feedback')
      .first()
      .find('.add-formnovalidate')
      .click();

    submitForm(this);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');

    // click the link to the list in the form footer
    cy.get('#swh-show-forge-add-requests-list').click();

    cy.wait('@addForgeRequestsList');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'stagit.smolnet.example.org');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'Pending');
  });

  it('should accept IRC forge contact URLs', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);
    populateForm('cgit', 'https://cgit.irc.example.org/', 'test', 'test@example.com', 'ircs://irc.libera.chat/example', 'on', 'test comment');

    cy.get('[name="forge_contact_url"]')
      .siblings('.invalid-feedback')
      .first()
      .find('.add-formnovalidate')
      .click();

    submitForm(this);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');

    // click the link to the list in the form footer
    cy.get('#swh-show-forge-add-requests-list').click();

    cy.wait('@addForgeRequestsList');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'cgit.irc.example.org');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'Pending');
  });

  it('should submit empty gitlab as suspended', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);

    cy.intercept('GET', 'https://empty.gitlab.example.com/api/v4/projects?per_page=1', {
      statusCode: 200,
      body: [],
    }).as('gitlabProjectsAPI');

    populateForm('gitlab', 'https://empty.gitlab.example.com/', 'test', 'test@example.com', 'https://contact.example.com/', 'on', 'test comment');
    submitForm(this);

    cy.wait('@gitlabProjectsAPI');

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');

    cy.get('#userMessageDetail')
      .should('contain', 'Suspended');

    // click the link to the list in the form footer
    cy.get('#swh-show-forge-add-requests-list').click();

    cy.wait('@addForgeRequestsList');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'empty.gitlab.example.com');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'Suspended');
  });

  it('should show success for no contact', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);

    populateForm('gitlab', 'https://gitlab.nocontact.example.com/', '', '', '', 'on', '');

    // Disable checking if the example GitLab has public repos
    cy.get('#swh-input-forge-validate').invoke('val', 'off');

    submitForm(this);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');
  });

  it('should show success for two contacts', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);

    populateForm('gitlab', 'https://gitlab.twocontacts.example.com/', 'info', 'info@example.org', 'https://contact.example.org/', 'on', 'test comment');

    cy.get('#swh-add-forge-contact-email').click();
    cy.get('[name="forge_contact_name"]').eq(1).clear().type('gitlab admin');
    cy.get('[name="forge_contact_email"]').eq(1).clear().type('gitlab-admin@example.org');

    cy.get('#swh-add-forge-contact-url').click();
    cy.get('[name="forge_contact_url"]').eq(1).clear().type('https://it-support.twocontacts.example.com/');

    // Disable checking if the example GitLab has public repos
    cy.get('#swh-input-forge-validate').invoke('val', 'off');

    submitForm(this);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');
  });

  it('should convert pastes into valid contacts', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);

    const name = "test name";
    const name_ = `${name} `;
    const email = "test@example.org";
    const _email_ = `<${email}>`;
    const nameEmail = `${name_}${_email_}`;

    const name1 = "test1 name";
    const name1_ = `${name1} `;
    const email1 = "test1@example.org";
    const _email1_ = `<${email1}>`;
    const nameEmail1 = `${name1_}${_email1_}`;

    const name2 = "test2 name";
    const name2_ = `${name2} `;
    const email2 = "test2@example.org";
    const _email2_ = `<${email2}>`;
    const nameEmail2 = `${name2_}${_email2_}`;

    const nameEmails12 = `${nameEmail1}, ${nameEmail2}`;

    const url = 'www.example.org/contact';
    const http_url = `http://${url}`;
    const url1 = 'https://contact1.example.org/form';
    const url2 = 'https://contact2.example.org/form';
    const urls12 = `${url1} ${url2}`

    cy.get('.forge_contact_email').should('not.exist');
    cy.get('[name="forge_contact_name"]').should('not.exist');
    cy.get('[name="forge_contact_email"]').should('not.exist');

    cy.get('#swh-add-forge-contact-email').click();

    cy.get('.forge_contact_email').should('have.length', 1);
    cy.get('[name="forge_contact_name"]').should('have.length', 1).and('have.attr', 'type', 'text');
    cy.get('[name="forge_contact_email"]').should('have.length', 1).and('have.attr', 'type', 'email');

    cy.get('[name="forge_contact_name"]')
      .invoke('val', nameEmail)
      .trigger('input', { eventConstructor: 'InputEvent', inputType: 'insertFromPaste', data: nameEmail });

    cy.get('.forge_contact_email').should('have.length', 1);
    cy.get('[name="forge_contact_name"]').should('have.value', name);
    cy.get('[name="forge_contact_email"]').should('have.value', email);

    cy.get('#swh-add-forge-contact-emails')
      .invoke('val', nameEmails12)
      .trigger('input', { eventConstructor: 'InputEvent', inputType: 'insertFromPaste', data: nameEmails12 });

    cy.get('#swh-add-forge-contact-emails')
      .then((el) => {
        expect(el.value).to.equal(el.defaultValue);
      });

    cy.get('.forge_contact_email').should('have.length', 3);
    cy.get('[name="forge_contact_name"]').eq(0).should('have.value', name);
    cy.get('[name="forge_contact_email"]').eq(0).should('have.value', email);
    cy.get('[name="forge_contact_name"]').eq(1).should('have.value', name1);
    cy.get('[name="forge_contact_email"]').eq(1).should('have.value', email1);
    cy.get('[name="forge_contact_name"]').eq(2).should('have.value', name2);
    cy.get('[name="forge_contact_email"]').eq(2).should('have.value', email2);

    cy.get('.forge_contact_url').should('not.exist');
    cy.get('[name="forge_contact_url"]').should('not.exist');

    cy.get('#swh-add-forge-contact-url').click();

    cy.get('.forge_contact_url').should('have.length', 1);
    cy.get('[name="forge_contact_url"]').should('have.length', 1).and('have.attr', 'type', 'url');

    cy.get('[name="forge_contact_url"]')
      .invoke('val', url)
      .trigger('input', { eventConstructor: 'InputEvent', inputType: 'insertFromPaste', data: url });

    cy.get('.forge_contact_url').should('have.length', 1);
    cy.get('[name="forge_contact_url"]').should('have.value', http_url);

    cy.get('#swh-add-forge-contact-urls')
      .invoke('val', urls12)
      .trigger('input', { eventConstructor: 'InputEvent', inputType: 'insertFromPaste', data: urls12 });

    cy.get('#swh-add-forge-contact-urls')
      .then((el) => {
        expect(el.value).to.equal(el.defaultValue);
      });

    cy.get('.forge_contact_url').should('have.length', 3)
    cy.get('[name="forge_contact_url"]').should('have.length', 3)
    cy.get('[name="forge_contact_url"]').eq(0).should('have.value', http_url);
    cy.get('[name="forge_contact_url"]').eq(1).should('have.value', url1);
    cy.get('[name="forge_contact_url"]').eq(2).should('have.value', url2);
  });

  it('should show error message on conflict but allow updating details', function() {
    cy.task('db:add_forge_now:delete');
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);
    populateForm('bitbucket', 'https://gitlab.example.com/', 'test name', 'test@example.com', 'https://contact.example.com/', 'on', 'test comment');
    submitForm(this);
    cy.contains('logout').click();

    cy.user2Login();
    cy.visit(this.addForgeNowUrl);
    // Modify the submission details except the URL
    populateForm('gitlab', 'https://gitlab.example.com/', 'test2 name', 'test2@example.com', 'https://contact2.example.com/', 'on', 'test2 comment');

    // Add a second URL contact to check comment language later
    cy.get('#swh-add-forge-contact-url').click();
    cy.get('[name="forge_contact_url"]').eq(1).clear().type('https://contact3.example.com/');

    // Disable checking if the example GitLab has public repos
    cy.get('#swh-input-forge-validate').invoke('val', 'off');

    submitForm(this); // Submitting the same forge URL again with different details

    cy.get('#userMessage')
      .should('have.class', 'text-bg-danger')
      .should('contain', 'already exists');

    cy.get('#userMessageActions')
      .should('not.be.empty');

    cy.get('#requestId')
    .invoke('val')
    .then((requestId) => {
      cy.intercept('POST', `${this.Urls.api_1_add_forge_request_revise(requestId)}**`)
        .as('addForgeRequestRevise');

      cy.get('#updateExpander').click();

      cy.get('#updateType').check();
      cy.get('#updateEmails').check();
      cy.get('#updateURLs').check();
      cy.get('#updateComment').check();

      cy.get('#updateConfirm').click();

      cy.wait('@addForgeRequestRevise');

      cy.get('#userMessage')
        .should('have.class', 'text-bg-success')
        .should('contain', `Updated forge request #${requestId}`);

      cy.contains('logout').click();

      cy.adminLogin();
      cy.intercept(`${this.Urls.api_1_add_forge_request_get(requestId)}**`).as('forgeRequestGet');
      cy.visit(this.Urls.add_forge_now_request_dashboard(requestId));
      cy.wait('@forgeRequestGet');

      cy.get('#requestStatus').contains('Feedback to handle');

      cy.get('#requestType').contains('gitlab');

      cy.get('#requestContacts').contains('test name');
      cy.get('#requestContacts').contains('test@example.com');
      cy.get('#requestContacts').contains('https://contact.example.com/');
      cy.get('#requestContacts').contains('test2 name');
      cy.get('#requestContacts').contains('test2@example.com');
      cy.get('#requestContacts').contains('https://contact2.example.com/');
      cy.get('#requestContacts').contains('https://contact3.example.com/');

      cy.get('#requestHistory').contains('test comment');
      cy.get('#requestHistory').contains('test2 comment');

      cy.get('.history-item').first().find('.btn').click();
      cy.get('.history-item').last().find('.btn').click();

      cy.get('.history-item').first().find('.btn')
        .should('contain', 'From user (SUBMITTER) on ');
      cy.get('.history-item').first().find('pre')
        .should('contain', 'test comment')

      cy.get('.history-item').last().find('.btn')
        .should('contain', 'From user2 (USER) on ');
      cy.get('.history-item').last().find('pre')
        .should('contain', 'test2 comment')
        .and('contain', 'Changed from bitbucket to gitlab')
        .and('contain', 'Added 1 contact email')
        .and('contain', 'Added 2 contact URLs');
    });
  });

  it('should show block repeated quick submissions', function() {
    cy.task('db:add_forge_now:delete');
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);

    populateForm('forgejo', 'https://forgejo.example.org/', 'test', 'test@example.org', 'https://contact.example.org/', 'on', 'test comment');

    // Quickly clicking the submit button twice
    submitForm(this, false, true);

    cy.wait(2000);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');

    cy.get('#swh-add-forge-requests-list-tab').click();

    cy.wait('@addForgeRequestsList');
    // ensure datatable got rendered
    cy.wait(100);

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'forgejo.example.org');

    cy.get('#add-forge-request-browse')
      .should('be.visible')
      .should('contain', 'Pending');

    cy.get('table#add-forge-request-browse tbody tr')
      .should('have.length', 1);

    cy.get('@addForgeRequestCreate.all')
      .should('have.length', 1);
  });

  it('should show error message', function() {
    cy.userLogin();

    cy.visit(this.addForgeNowUrl);

    populateForm(
      'bitbucket', '', 'test', 'test@example.com', 'https://contact.example.com/', 'off', 'comment',
    );
    submitForm(this);

    cy.get('#requestCreateForm').then(
      $form => expect($form[0].checkValidity()).to.be.false,
    );

  });

  const invalidForgeInputData = [
    ['bitbucket', 'bitbucket.example.org'], // missing URL scheme
    ['gitlab', 'https://gitlab.example.com'], // missing trailing slash
    ['gitea', 'https://gitea.example.com/explore/repos'], // not a base URL
    ['gitlab', 'https://gitlab.com/user/project'], // gitlab repo URL, not a new forge
    ['gitlab', 'https://github.com/user/project'], // github repo URL, not a forge
  ];

  invalidForgeInputData.forEach(forgeInputData => {
    const [forgeType, forgeURL] = forgeInputData;
    it(`should not validate form for such invalid forge URL: ${forgeURL}`, function() {
      cy.userLogin();
      cy.visit(this.addForgeNowUrl);
      populateForm(forgeType, forgeURL, 'test', 'test@example.com', 'https://contact.example.com/', 'on', 'test comment');
      submitForm(this);

      cy.get('#swh-input-forge-url')
        .then(input => {
          assert.isFalse(input[0].checkValidity());
        });
    });
  });

  it('should show backend feedback in frontend feedback', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl, {
      onBeforeLoad(win) {
        // Accept invalid as hostname for this test
        win.swhAcceptDomains.push('invalid');
      }
    });

    // email/URLs here pass frontend validation but not backend validation
    populateForm('cgit', 'http://invalid/', 'test name', 'test@invalid', 'https://invalid/contact', 'on', 'test comment');
    submitForm(this);

    cy.get('[name="forge_url"]')
      .siblings('.invalid-feedback')
      .first()
      .contains('Enter a valid URL');

    cy.get('[name="forge_contact_email"]')
      .siblings('.invalid-feedback')
      .first()
      .contains('Enter a valid email');

    cy.get('[name="forge_contact_url"]')
      .siblings('.invalid-feedback')
      .first()
      .contains('Enter a valid URL');
  });

  it('should show errors for invalid contacts but allow some overrides', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl);

    populateForm('cgit', 'https://cgit.example.org/', '', 'invalid email', 'invalid URL', 'on', 'test comment');

    cy.get('[name="forge_contact_name"]')
      .siblings('.invalid-feedback')
      .should('not.exist');

    cy.get('[name="forge_contact_email"]')
      .siblings('.invalid-feedback')
      .first()
      .contains('Must be a valid email address');

    cy.get('[name="forge_contact_url"]')
      .siblings('.invalid-feedback')
      .first()
      .contains('Must be a valid URL');

    populateForm('cgit', 'https://cgit.example.org/', 'user@example.org', 'user@example.org', 'ftp://ftp.example.org/contact/', 'on', 'test comment', false);

    cy.get('[name="forge_contact_name"]')
      .siblings('.invalid-feedback')
      .first()
      .within(() => {
        cy.contains('Must not be emails or links');
        cy.contains('Must not be identical to email');
      });

    cy.get('[name="forge_contact_email"]')
      .siblings('.invalid-feedback')
      .first()
      .contains('Should not be your email');

    cy.get('[name="forge_contact_url"]')
      .siblings('.invalid-feedback')
      .first()
      .contains('Should be a http/https URL');

    cy.get('[name="forge_contact_name"]').first().clear().type('test name');

    cy.get('[name="forge_contact_email"]')
      .siblings('.invalid-feedback')
      .first()
      .find('.add-formnovalidate')
      .click();

    cy.get('[name="forge_contact_email"]')
      .siblings()
      .find('.invalid-feedback')
      .should('not.exist');

    cy.get('[name="forge_contact_url"]')
      .siblings('.invalid-feedback')
      .first()
      .find('.add-formnovalidate')
      .click();

    cy.get('[name="forge_contact_url"]')
      .siblings()
      .find('.invalid-feedback')
      .should('not.exist');

    submitForm(this);

    cy.get('#userMessage')
      .should('have.class', 'text-bg-success');

  });

  it('should submit and list add forge now request without javascript', function() {
    cy.userLogin();
    cy.visit(this.addForgeNowUrl, {script: false});
    populateForm('gitlab', 'https://gitlab.example.com/no-js/', 'test', 'test@example.com', 'https://contact.example.com/', 'on', 'test comment', false);
    submitForm(this, true);

    cy.get('.alert-success')
      .should('contain', 'Your request has been submitted');

    cy.visit(this.addForgeRequestsListUrl + '?no_js=on', {script: false});

    cy.get('#add-forge-request-browse-no-js')
      .should('be.visible')
      .should('contain', 'gitlab.example.com');

    cy.get('#add-forge-request-browse-no-js')
      .should('be.visible')
      .should('contain', 'PENDING');
  });

});
