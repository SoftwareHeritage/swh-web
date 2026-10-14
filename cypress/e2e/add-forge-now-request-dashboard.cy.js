/**
 * Copyright (C) 2022-2026  The Software Heritage developers
 * See the AUTHORS file at the top-level directory of this distribution
 * License: GNU Affero General Public License version 3, or any later version
 * See top-level LICENSE file for more information
 */

let requestId;
let requestForgeDomain;
let requestInboundEmailAddress;

const requestData = {
  forge_type: 'bitbucket',
  forge_url: 'test.example.com',
  forge_contact_email: 'test@example.com',
  forge_contact_name: 'test user',
  forge_contact_url: 'https://contact.example.com',
  submitter_forward_username: true,
  forge_contact_comment: 'test comment',
};

function createDummyRequest(urls, comment) {
  cy.task('db:add_forge_now:delete');
  cy.userLogin();

  return cy.getCookie('csrftoken').its('value').then((token) => {
    cy.request({
      method: 'POST',
      url: urls.api_1_add_forge_request_create(),
      body: {...requestData, ...(comment != null && {forge_contact_comment: comment})},
      headers: {
        'X-CSRFToken': token,
      },
    }).then((response) => {
      // setting requestId and forgeDomain from response
      requestId = response.body.id;
      requestForgeDomain = response.body.forge_domain;
      requestInboundEmailAddress = response.body.inbound_email_address;
      // logout the user
      cy.visit(urls.swh_web_homepage());
      cy.contains('logout').click();
    });
  });
}

function genEmailSrc() {
  return `Message-ID: <d5c43e75-2a11-250a-43e3-37034ae3904b@example.com>
Date: Tue, 19 Apr 2022 14:00:56 +0200
MIME-Version: 1.0
User-Agent: Mozilla/5.0 (X11; Linux x86_64; rv:91.0) Gecko/20100101
 Thunderbird/91.8.0
To: ${requestData.forge_contact_email}
Cc: ${requestInboundEmailAddress}
Subject: Software Heritage archival notification for test.example.com
Content-Language: en-US
From: Test Admin <admin@example.com>
Content-Type: text/plain; charset=UTF-8; format=flowed
Content-Transfer-Encoding: 7bit

Dear forge administrator,

The mission of Software Heritage is to collect, preserve and share all
the publicly available source code (see
https://www.softwareheritage.org for more information).

We just received a request to add the forge hosted at ${requestData.forge_url}
to the list of software origins that are archived, and it is our
understanding that you are the contact person for this forge.

In order to archive the forge contents, we will have to periodically
pull the public repositories it contains and clone them into the
Software Heritage archive.

Please let us know if there are any technical issues to consider before
 we launch the archival of the public repositories hosted on your
 infrastructure.(use "Reply all" to ensure our system will process
 your answer properly)

In the absence of an answer to this message, we will start to archive
your forge in the coming weeks (only the publicly accessible
repositories will be archived)

Thank you in advance for your help.

Kind regards,
The Software Heritage team
`;
}

describe('Test add forge now request dashboard load', function() {

  beforeEach(function() {
    createDummyRequest(this.Urls).then(() => {
      const url = this.Urls.add_forge_now_request_dashboard(requestId);
      // request dashboard require admin permissions to view
      cy.adminLogin();
      cy.intercept(`${this.Urls.api_1_add_forge_request_get(requestId)}**`).as('forgeRequestGet');
      cy.visit(url);
      cy.get('.swh-add-forge-now-moderation-item')
        .should('have.class', 'active');
    });
  });

  it('should load add forge request details', function() {
    cy.wait('@forgeRequestGet');
    cy.get('#requestStatus')
      .should('contain', 'Pending');

    cy.get('#requestType')
      .should('contain', 'bitbucket');

    cy.get('#requestURL a')
      .should('have.attr', 'href', 'https://test.example.com');

    cy.get('#requestContacts')
      .should('contain', 'test user <test@example.com>');

    cy.get('#requestContacts')
      .should('contain', 'https://contact.example.com');

    cy.get('#requestContactConsent')
      .should('contain', 'true');
  });

  it('should show send message link', function() {
    cy.wait('@forgeRequestGet');

    cy.get('#contactForgeAdmin')
      .should('have.attr', 'emailTo')
      .then(emailTo => {
        expect(emailTo).to.include('test user ');
        expect(emailTo).to.include('<test@example.com>');
      });

    cy.get('#contactForgeAdmin')
      .should('have.attr', 'emailsubject')
      .and('include', `Software Heritage archival notification for ${requestForgeDomain}`);
  });

  it('should not show any error message', function() {
    cy.wait('@forgeRequestGet');

    cy.get('#fetchError')
      .should('have.class', 'd-none');
    cy.get('#requestDetails')
      .should('not.have.class', 'd-none');
  });

  it('should show error message for an api error', function() {
    // requesting with a non existing request ID
    const invalidRequestId = requestId + 10;
    const url = this.Urls.add_forge_now_request_dashboard(invalidRequestId);

    cy.intercept(
      `${this.Urls.api_1_add_forge_request_get(invalidRequestId)}**`,
      {statusCode: 400}).as('forgeAddInvalidRequest');

    cy.visit(url);
    cy.wait('@forgeAddInvalidRequest');
    cy.get('#fetchError')
      .should('not.have.class', 'd-none');
    cy.get('#requestDetails')
      .should('have.class', 'd-none');
  });

  it('should load add forge request history', function() {
    cy.wait('@forgeRequestGet');

    cy.get('#requestHistory')
      .children()
      .should('have.length', 1);

    cy.get('#requestHistory')
      .children()
      .should('contain', 'New status: Pending');

    cy.get('#requestHistory')
      .should('contain', 'From user (SUBMITTER)');

    cy.get('#requestHistory')
      .children()
      .should('contain', 'test comment');
  });

  it('should load possible next status', function() {
    cy.wait('@forgeRequestGet');
    // 3 possible next status and the comment option
    cy.get('#decisionOptions')
      .children()
      .should('have.length', 4);
  });
});

function populateAndSubmitForm() {
  cy.get('#decisionOptions').select('WAITING_FOR_FEEDBACK');
  cy.get('#updateComment').type('This is an update comment');
  cy.get('#updateRequestForm #update-request-submit').click();
}

describe('Test add forge now request update', function() {
  let comment;

  beforeEach(function() {
    createDummyRequest(this.Urls, comment).then(() => {

      this.url = this.Urls.add_forge_now_request_dashboard(requestId);
      cy.adminLogin();
      // intercept GET API on page load
      cy.intercept(`${this.Urls.api_1_add_forge_request_get(requestId)}**`).as('forgeRequestGet');
      // intercept update POST API
      cy.intercept('POST', `${this.Urls.api_1_add_forge_request_update(requestId)}**`).as('forgeRequestUpdate');
      cy.intercept('POST', `${this.Urls.api_1_add_forge_request_contacts_update(requestId)}**`).as('forgeRequestUpdateContacts');
      cy.visit(this.url).then(() => {
        cy.wait('@forgeRequestGet');
      });
    });
  });

  it('should submit correct details', function() {
    populateAndSubmitForm();

    // Making sure posting the right data
    cy.wait('@forgeRequestUpdate').its('request.body')
      .should('include', 'new_status')
      .should('include', 'text')
      .should('include', 'WAITING_FOR_FEEDBACK');
  });

  it('should show success message', function() {
    populateAndSubmitForm();

    // Making sure showing the success message
    cy.wait('@forgeRequestUpdate');
    cy.get('#userMessage')
      .should('contain', 'The request status has been updated')
      .should('not.have.class', 'text-bg-danger')
      .should('have.class', 'text-bg-success');
  });

  it('should update the history after submit', function() {
    populateAndSubmitForm();

    // Making sure the UI is updated after the submit
    cy.wait('@forgeRequestGet');
    cy.get('#requestStatus')
      .should('contain', 'Waiting for feedback');

    cy.get('#requestHistory')
      .children()
      .should('have.length', 2);

    cy.get('#requestHistory')
      .children()
      .should('contain', 'New status: Waiting for feedback');

    cy.get('#requestHistory')
      .children()
      .should('contain', 'This is an update comment');

    cy.get('#requestHistory')
      .children()
      .should('contain', 'Status changed to: Waiting for feedback');

    cy.get('#decisionOptions')
      .children()
      .should('have.length', 6);
  });

  it('should update the history after receiving email', function() {
    const emailSrc = genEmailSrc();
    cy.task('processAddForgeNowInboundEmail', emailSrc);

    // Refresh page and wait for the async request to complete
    cy.visit(this.url);
    cy.wait('@forgeRequestGet');

    cy.get('#requestHistory')
      .children()
      .should('have.length', 2);

    cy.get('#historyItem1')
      .click()
      .should('contain', 'New status: Waiting for feedback');

    cy.get('#historyItemBody1')
      .find('a')
      .should('contain', 'Open original message in email client')
      .should('have.prop', 'href').and('contain', '/message-source/').then(function(href) {
        cy.request(href).then((response) => {
          expect(response.headers['content-type'])
            .to.equal('text/email');

          expect(response.headers['content-disposition'])
            .to.match(/filename="add-forge-now-test.example.com-message\d+.eml"/);

          expect(response.body)
            .to.equal(emailSrc);
        });
      });
  });

  context('Empty initial comment', () => {
    beforeEach(() => { comment = ''; });

    it('should allow history text selection and hide empty posts', function() {
      populateAndSubmitForm();
      cy.wait('@forgeRequestUpdate');
      cy.wait('@forgeRequestGet');

      cy.get('#requestHistory')
        .children()
        .should('have.length', 2);

      cy.get('#historyItem0')
        .find('a')
        .should('have.class', 'pe-none')
        .and('not.have.attr', 'data-bs-toggle');

      cy.get('#historyItem0')
        .parent()
        .and('not.have.class', 'border-dark');

      cy.get('#historyItemBody0')
        .should('not.exist');

      cy.get('#historyItem1')
        .find('a')
        .should('have.class', 'pe-auto')
        .and('have.attr', 'data-bs-toggle', 'collapse');

      cy.get('#historyItem1')
        .parent()
        .should('have.class', 'border-dark');

      cy.get('#historyItemBody1')
        .should('have.class', 'collapse')
        .and('not.be.visible');

      cy.get('#historyItem0')
        .find('a')
        .click({ force: true });

      cy.get('.history-item').first().find('pre')
        .should('not.exist');

      cy.get('#historyItem1')
        .find('a')
        .click();

      cy.get('.history-item').last().find('pre')
        .should('contain', 'update comment')
    });
  });

  it('should show an error on API failure', function() {
    cy.intercept('POST', `${this.Urls.api_1_add_forge_request_update(requestId)}**`,
                 {forceNetworkError: true})
      .as('updateFailedRequest');
    cy.get('#updateComment').type('This is an update comment');
    cy.get('#updateRequestForm #update-request-submit').click();

    cy.wait('@updateFailedRequest');
    cy.get('#userMessage')
      .should('contain', 'Sorry; Updating the request failed')
      .should('have.class', 'text-bg-danger')
      .should('not.have.class', 'text-bg-success');
  });

  it('should update the contacts after submit', function() {

    const forge_contact_name_ = `${requestData.forge_contact_name} `;
    const _forge_contact_email_ = `<${requestData.forge_contact_email}>`;
    const forge_contact_nameEmail = `${forge_contact_name_}${_forge_contact_email_}`;

    const name = 'test user0 edited';
    const name_ = `${name} `;
    const email = 'test0-edited@example.org';
    const _email_ = `<${email}>`;
    const nameEmail = `${name_}${_email_}`;

    const name0 = 'test user0 pasted';
    const name0_ = `${name0} `;
    const email0 = 'test0-pasted@example.org';
    const _email0_ = `<${email0}>`;
    const nameEmail0 = `${name0_}${_email0_}`;

    const name1 = 'test user1 added';
    const name1_ = `${name1} `;
    const email1 = 'test1-added@example.org';
    const _email1_ = `<${email1}>`;
    const nameEmail1 = `${name1_}${_email1_}`;

    const name2 = 'test user2 deleted';
    const name2_ = `${name2} `;
    const email2 = 'test2-deleted.org';
    const _email2_ = `<${email2}>`;
    const nameEmail2 = `${name2_}${_email2_}`;

    const name3 = '';
    const name3_ = `${name3} `;
    const email3 = 'test3-added@example.org';
    const _email3_ = `<${email3}>`;
    const nameEmail3 = `${name3_}${_email3_}`;

    const name4 = 'test user4 pasted';
    const name4_ = `${name4} `;
    const email4 = 'test4-pasted@example.org';
    const _email4_ = `<${email4}>`;
    const nameEmail4 = `${name4_}${_email4_}`;

    const name5 = 'test user5 pasted';
    const name5_ = `${name5} `;
    const email5 = 'test5-pasted@example.org';
    const _email5_ = `<${email5}>`;
    const nameEmail5 = `${name5_}${_email5_}`;

    const nameEmails45 = `${nameEmail4}, ${nameEmail5}`;

    const forge_contact_url = requestData.forge_contact_url;
    const url = 'https://contact0-edited.example.com'
    const url0 = 'https://contact0-pasted.example.com'
    const url1 = 'https://contact1-added.example.com';
    const url2 = 'https://contact2-deleted.example.com';
    const url3 = 'https://contact3-pasted.example.org';
    const url4 = 'https://contact4-pasted.example.org';
    const urls34 = `${url3} ${url4}`;
    const url5 = 'gemini://contact5-added.example.com';
    const url6 = 'ircs://irc.libera.chat/example';

    cy.get('.forge_contact_email').should('have.length', 1);
    cy.get('[name="forge_contact_name"]').should('have.length', 1).and('have.attr', 'type', 'hidden');
    cy.get('[name="forge_contact_email"]').should('have.length', 1).and('have.attr', 'type', 'hidden');

    cy.get('.edit-contact-email').first().click();

    cy.get('.forge_contact_email').should('have.length', 1);
    cy.get('[name="forge_contact_name"]').should('have.length', 1).and('have.attr', 'type', 'text');
    cy.get('[name="forge_contact_email"]').should('have.length', 1).and('have.attr', 'type', 'email');

    cy.get('[name="forge_contact_name"]').first().typeVerify(name);
    cy.get('[name="forge_contact_email"]').first().typeVerify(email);

    cy.get('[name="forge_contact_name"]').first()
      .invoke('val', nameEmail0)
      .trigger('input', { eventConstructor: 'InputEvent', inputType: 'insertFromPaste', data: nameEmail0 });

    cy.get('.forge_contact_email').should('have.length', 1);
    cy.get('[name="forge_contact_name"]').last().should('have.value', name0);
    cy.get('[name="forge_contact_email"]').last().should('have.value', email0);

    cy.get('#add-contact-email').click();

    cy.get('.forge_contact_email').should('have.length', 2);

    cy.get('[name="forge_contact_name"]').last().typeVerify(name1);
    cy.get('[name="forge_contact_email"]').last().typeVerify(email1);

    cy.get('#add-contact-email').click();

    cy.get('.forge_contact_email').should('have.length', 3);

    cy.get('[name="forge_contact_name"]').last().typeVerify(name2);
    cy.get('[name="forge_contact_email"]').last().typeVerify(email2);

    cy.get('.remove-contact-email').last().click();

    cy.get('.forge_contact_email').should('have.length', 2);

    cy.get('#add-contact-email').click();

    cy.get('.forge_contact_email').should('have.length', 3);

    cy.get('[name="forge_contact_name"]').last().clear();
    cy.get('[name="forge_contact_email"]').last().typeVerify(email3);

    cy.get('#add-contact-emails')
      .invoke('val', nameEmails45)
      .trigger('input', { eventConstructor: 'InputEvent', inputType: 'insertFromPaste', data: nameEmails45 });

    cy.get('#add-contact-emails')
      .then((el) => {
        expect(el.value).to.equal(el.defaultValue);
      });

    cy.get('.forge_contact_email').should('have.length', 5);
    cy.get('[name="forge_contact_name"]').eq(-2).should('have.value', name4);
    cy.get('[name="forge_contact_email"]').eq(-2).should('have.value', email4);
    cy.get('[name="forge_contact_name"]').last().should('have.value', name5);
    cy.get('[name="forge_contact_email"]').last().should('have.value', email5);

    cy.get('.forge_contact_url').should('have.length', 1);
    cy.get('[name="forge_contact_url"]').should('have.length', 1).and('have.attr', 'type', 'hidden');

    cy.get('.edit-contact-url').first().click();

    cy.get('.forge_contact_url').should('have.length', 1);
    cy.get('[name="forge_contact_url"]').should('have.length', 1).and('have.attr', 'type', 'url');

    cy.get('[name="forge_contact_url"]').first().typeVerify(url);

    cy.get('[name="forge_contact_url"]').first()
      .invoke('val', url0)
      .trigger('input', { eventConstructor: 'InputEvent', inputType: 'insertFromPaste', data: url0 });

    cy.get('.forge_contact_url').should('have.length', 1);
    cy.get('[name="forge_contact_url"]').last().should('have.value', url0);

    cy.get('#add-contact-url').click();

    cy.get('.forge_contact_url').should('have.length', 2);

    cy.get('[name="forge_contact_url"]').last().typeVerify(url1);

    cy.get('#add-contact-url').click();

    cy.get('.forge_contact_url').should('have.length', 3);

    cy.get('[name="forge_contact_url"]').last().typeVerify(url2);

    cy.get('.remove-contact-url').last().click();

    cy.get('.forge_contact_url').should('have.length', 2);

    cy.get('#add-contact-urls')
      .invoke('val', urls34)
      .trigger('input', { eventConstructor: 'InputEvent', inputType: 'insertFromPaste', data: urls34 });

    cy.get('#add-contact-urls')
      .then((el) => {
        expect(el.value).to.equal(el.defaultValue);
      });

    cy.get('.forge_contact_url').should('have.length', 4);
    cy.get('[name="forge_contact_url"]').eq(-2).should('have.value', url3);
    cy.get('[name="forge_contact_url"]').last().should('have.value', url4);

    cy.get('#add-contact-url').click();

    cy.get('.forge_contact_url').should('have.length', 5);

    cy.get('[name="forge_contact_url"]').last().typeVerify(url5);

    cy.get('#add-contact-url').click();

    cy.get('.forge_contact_url').should('have.length', 6);

    cy.get('[name="forge_contact_url"]').last().typeVerify(url6);

    const verifyContacts = () => {

      cy.get('#requestContacts')
        .should('not.contain', forge_contact_nameEmail)
        .and('not.contain', nameEmail)
        .and('contain', nameEmail0)
        .and('contain', nameEmail1)
        .and('not.contain', nameEmail2)
        .and('contain', email3)
        .and('not.contain', nameEmail3)
        .and('contain', nameEmail4)
        .and('contain', nameEmail5);

      cy.get('#requestContacts')
        .should('not.contain', forge_contact_url)
        .and('not.contain', url)
        .and('contain', url0)
        .and('contain', url1)
        .and('not.contain', url2)
        .and('contain', url3)
        .and('contain', url4)
        .and('contain', url5)
        .and('contain', url6);

       cy.get('#requestContacts')
         .find('a[href^="https://portal.mozz.us/?url="]')
         .should('have.length', 1);

       cy.get('#requestContacts')
         .find('a[href^="https://web.libera.chat/"]')
         .should('have.length', 1);

    };

    cy.get('#update-contacts-submit').click();

    cy.wait('@forgeRequestUpdateContacts')
      .its('response.statusCode')
      .should('eq', 200);

    verifyContacts();

    cy.visit(this.url);
    cy.wait('@forgeRequestGet');

    verifyContacts();
  });
});
