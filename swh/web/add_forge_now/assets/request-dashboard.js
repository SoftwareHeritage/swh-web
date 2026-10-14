/**
 * Copyright (C) 2022-2026  The Software Heritage developers
 * See the AUTHORS file at the top-level directory of this distribution
 * License: GNU Affero General Public License version 3, or any later version
 * See top-level LICENSE file for more information
 */

import {csrfPost, getHumanReadableDate, handleFetchError, validateUrl} from 'utils/functions';
import {
  announceFormChanges,
  addForgeContactEmailsClick, addForgeContactEmailsInput,
  addForgeContactURLsClick, addForgeContactURLsInput,
} from './create-request';
import requestHistoryItem from './add-request-history-item.ejs';
import initialEmailTemplate from './forge-admin-email.ejs';
import startedEmailTemplate from './forge-started-email.ejs';
import successEmailTemplate from './forge-success-email.ejs';
import contactViewEmail from './moderator-contact-form-view-email.ejs';
import contactEditEmail from './moderator-contact-form-edit-email.ejs';
import contactViewURL from './moderator-contact-form-view-url.ejs';
import contactEditURL from './moderator-contact-form-edit-url.ejs';

let forgeRequest;

export function onRequestDashboardLoad(requestId, nextStatusesFor) {
  $(() => {
    populateRequestDetails(requestId, nextStatusesFor);

    $('#contactForgeAdmin').on('click', (event) => {
      contactForgeAdmin(event);
    });

    $('#updateRequestForm').on('submit', async function(event) {
      event.preventDefault();
      try {
        $(this).find('#update-request-submit').prop('disabled', true);
        const response = await csrfPost($(this).attr('action'),
                                        {'Content-Type': 'application/x-www-form-urlencoded'},
                                        $(this).serialize());
        handleFetchError(response);
        $('#userMessage').text('The request status has been updated ');
        $('#userMessage').removeClass('text-bg-danger');
        $('#userMessage').addClass('text-bg-success');
        populateRequestDetails(requestId, nextStatusesFor);
        $(this).find('#update-request-submit').prop('disabled', false);
      } catch (response) {
        $('#userMessage').text('Sorry; Updating the request failed');
        $('#userMessage').removeClass('text-bg-success');
        $('#userMessage').addClass('text-bg-danger');
        $(this).find('#update-request-submit').prop('disabled', false);
      }
    });

    $('#updateContactsForm').on('submit', async function(event) {
      event.preventDefault();
      try {
        $(this).find('#update-contacts-submit').prop('disabled', true);
        const response = await csrfPost($(this).attr('action'),
                                        {'Content-Type': 'application/x-www-form-urlencoded'},
                                        $(this).serialize());
        handleFetchError(response);
        $('#requestContacts').empty();
        populateContacts(await response.json());
        $('#userMessage').text(`The contacts have been updated`);
        $('#userMessage').removeClass('text-bg-danger');
        $('#userMessage').addClass('text-bg-success');
        $(this).find('#update-contacts-submit').prop('disabled', false);
      } catch (response) {
        $('#userMessage').text(`Sorry; Updating the contacts failed`);
        $('#userMessage').removeClass('text-bg-success');
        $('#userMessage').addClass('text-bg-danger');
        $(this).find('#update-contacts-submit').prop('disabled', false);
      }
    });
  });
}

async function populateRequestDetails(requestId, nextStatusesFor) {
  try {
    const response = await fetch(Urls.api_1_add_forge_request_get(requestId));
    handleFetchError(response);
    const data = await response.json();
    forgeRequest = data.request;

    $('#requestStatus').text(swh.add_forge_now.formatRequestStatusName(forgeRequest.status));
    $('#requestType').text(forgeRequest.forge_type);
    const htmlForgeURL =
      `<a href="${encodeURI(forgeRequest.forge_url)}" target="_blank" rel="noopener noreferrer">` +
      `${swh.webapp.filterXSS(forgeRequest.forge_url)}</a>`;
    $('#requestURL').html(htmlForgeURL);
    $('#requestContactConsent').text(forgeRequest.submitter_forward_username);
    $('#updateComment').val('');
    populateContacts(forgeRequest);
    populateRequestHistory(data.history);
    populateDecisionSelectOption(forgeRequest.status, nextStatusesFor);
  } catch (e) {
    if (e instanceof Response) {
      // The fetch request failed (in handleFetchError), show the error message
      $('#fetchError').removeClass('d-none');
      $('#requestDetails').addClass('d-none');
    } else {
      // Unknown exception, pass it through
      throw e;
    }
  }
}

function populateRequestHistory(history) {
  $('#requestHistory').children().remove();

  history.forEach((event, index) => {
    const historyEvent = requestHistoryItem({
      'event': event,
      'index': index,
      'getHumanReadableDate': getHumanReadableDate,
    });
    $('#requestHistory').append(historyEvent);
  });
}

export function populateDecisionSelectOption(currentStatus, nextStatusesFor) {

  // Determine the possible next status out of the current one
  const nextStatuses = nextStatusesFor[currentStatus];

  function addStatusOption(status, index) {
    // Push the next possible status options
    const label = swh.add_forge_now.formatRequestStatusName(status);
    $('#decisionOptions').append(
      `<option value="${status}">${label}</option>`,
    );
  }
  // Remove all the options and add new ones
  $('#decisionOptions').children().remove();
  nextStatuses.forEach(addStatusOption);
  $('#decisionOptions').append(
    '<option hidden disabled selected value> -- Add a comment -- </option>',
  );
}

function parseIRCURL(ircURL) {
  var [channel, nickname] = ['', ''];
  if (ircURL.path) {
    var path = ircURL.path;
    path = path.startsWith('/') ? path.slice(1) : path;
    const [target, ...params] = path.split(',');
    if (['isnick', 'isuser'].some((param) => params.includes(param))) {
      nickname = target;
    } else {
      channel = target.startsWith('#') ? target : `#${target}`;
    }
  }
  return [channel, nickname];
}

function proxy(url) {
  if (url) {
    // https://wiki.archiveteam.org/index.php/SmolNet#Proxies
    // https://portal.mozz.us/
    const mozzSchemes = 'gemini gopher finger spartan text nex scroll';
    const mozzProtocols = mozzSchemes.split(' ').map((i) => `${i}:`);
    const mozzProxiable = validateUrl(url, mozzProtocols);
    if (mozzProxiable) {
      // https://portal.mozz.us/about#proxy-links
      const proxyURL = new URL('https://portal.mozz.us/');
      proxyURL.searchParams.set('url', url);
      return proxyURL.href;
    }

    // https://en.wikipedia.org/wiki/IRC
    // https://ircdocs.horse/specs/
    // https://tools.ietf.org/html/draft-butcher-irc-url-04
    const ircSchemes = 'irc ircs irc6';
    const ircProtocols = ircSchemes.split(' ').map((i) => `${i}:`);
    const ircURL = validateUrl(url, ircProtocols);
    if (ircURL) {
      var webURL;
      const [channel] = parseIRCURL(ircURL);
      if (ircURL.hostname === 'irc.libera.chat') {
        // https://libera.chat/guides/webchat
        webURL = new URL('https://web.libera.chat/');
        if (channel) {
          return `${webURL.href}${channel}`;
        }
      } else if (ircURL.hostname === 'irc.oftc.net') {
        // https://www.oftc.net/WebChat/
        webURL = new URL('https://webchat.oftc.net/');
        if (channel) {
          webURL.searchParams.set('channels', channel);
        }
      } else if (ircURL.hostname === 'irc.hackint.org') {
        // https://www.hackint.org/webchat
        // https://thelounge.chat/docs/guides/network-overrides
        webURL = new URL('https://chat.hackint.org/');
        if (channel) {
          webURL.searchParams.set('channels', channel);
        }
      } else if (ircURL.hostname === 'irc.efnet.org') {
        // https://www.efnet.org/#connect
        webURL = new URL('https://chat.efnet.org/');
        if (channel) {
          return `${webURL.href}${channel}`;
        }
      }
      if (webURL) {
        return webURL.href;
      }
    }
  }
}

function populateContacts(data) {
  const names = data.forge_contact_names;
  const emails = data.forge_contact_emails;
  const nameEmails = Array.from(Iterator.zip([names, emails]));
  const emailAddrs = nameEmails.map(([name, email]) => !name?.trim() ? email : `${name} <${email}>`);
  const contactEmails = Array.from(Iterator.zip([names, emails, emailAddrs]));
  const formEmails = contactEmails.map(([name, email, addr]) => contactViewEmail({name, email, addr}));
  $('#requestContacts').append(formEmails);

  // Setting data for the email, now adding static data
  const mods = 'Software Heritage Archival Moderators <archival@softwareheritage.org>';
  const emailTo = emailAddrs.join(', ');
  const emailCc = `Software Heritage AFNR#${forgeRequest.id} <${forgeRequest.inbound_email_address}>`;
  const emailReply = `${emailCc}, ${mods}, ${emailTo}`;
  $('#contactForgeAdmin').attr('emailTo', emailTo);
  $('#contactForgeAdmin').attr('emailCc', emailCc);
  $('#contactForgeAdmin').attr('emailReply', emailReply);
  $('#contactForgeAdmin').attr('emailSubject', `Software Heritage archival notification for ${forgeRequest.forge_domain}`);

  const urls = data.forge_contact_urls;
  const proxyURLs = urls.map((url) => proxy(url));
  const urlPairs = Array.from(Iterator.zip([urls, proxyURLs]));
  const formURLs = urlPairs.map(([url, proxyURL]) => contactViewURL({url, proxyURL}));
  $('#requestContacts').append(formURLs);
}

export function modAddContactEmail() {
  const contact = $(contactEditEmail({name: '', email: ''}));
  $('#requestContacts').append(contact);
  announceFormChanges('Added a forge contact email to the form');
  return contact;
}

export function modEditContactEmail(el) {
  const contact = $(el).closest('.forge_contact_email');
  const name = contact.find('input[name="forge_contact_name"]').val();
  const email = contact.find('input[name="forge_contact_email"]').val();
  contact.replaceWith(contactEditEmail({name, email}));
  announceFormChanges('Replaced forge contact email with editor');
}

export async function modAddContactEmailsClick(el) {
  addForgeContactEmailsClick(el, modAddContactEmail);
}

export function modAddContactEmailsInput(ev, el) {
  addForgeContactEmailsInput(ev, el, modAddContactEmail, false);
}

export function modAddContactURL() {
  const contact = $(contactEditURL({url: ''}));
  $('#requestContacts').append(contact);
  announceFormChanges('Added a forge contact URL to the form');
  return contact;
}

export function modEditContactURL(el) {
  const contact = $(el).closest('.forge_contact_url');
  const url = contact.find('input[name="forge_contact_url"]').val();
  contact.replaceWith(contactEditURL({url}));
  announceFormChanges('Replaced forge contact URL with editor');
}

export async function modAddContactURLsClick(el) {
  addForgeContactURLsClick(el, modAddContactURL);
}

export function modAddContactURLsInput(ev, el) {
  addForgeContactURLsInput(ev, el, modAddContactURL, false);
}

function contactForgeAdmin(event) {
  // Open the mailclient with pre-filled text
  const mailTo = encodeURIComponent($('#contactForgeAdmin').attr('emailTo'));
  const mailCc = encodeURIComponent($('#contactForgeAdmin').attr('emailCc'));
  const mailReply = encodeURIComponent($('#contactForgeAdmin').attr('emailReply'));
  const subject = encodeURIComponent($('#contactForgeAdmin').attr('emailSubject'));
  const forgeAdminName = forgeRequest.forge_contact_names?.[0];
  const forgeAdminDomain = `${forgeRequest.forge_domain} admin`;
  const forgeAdmin = forgeAdminName ?? forgeAdminDomain;
  const forgeUrl = forgeRequest.forge_url;
  const forgeUrlEnc = encodeURIComponent(forgeUrl);
  const issueId = forgeRequest.issue_id;
  const issueIdEnc = encodeURIComponent(issueId);
  // select email template according to the status:
  let emailText = '';
  if (forgeRequest.status === 'PENDING') {
    emailText = encodeURIComponent(initialEmailTemplate({forgeUrl, forgeAdmin}).trim().replace(/\n/g, '\r\n'));
  }
  if (['ACCEPTED', 'SCHEDULED', 'FIRST_LISTING_DONE'].includes(forgeRequest.status)) {
    emailText = encodeURIComponent(startedEmailTemplate({issueIdEnc, forgeAdmin}).trim().replace(/\n/g, '\r\n'));
  }
  if (forgeRequest.status === 'FIRST_ORIGIN_LOADED') {
    emailText = encodeURIComponent(successEmailTemplate({forgeUrl, forgeUrlEnc, forgeAdmin}).trim().replace(/\n/g, '\r\n'));
  }
  const w = window.open('', '_blank', '', true);
  w.location.href = `mailto:${mailTo}?Cc=${mailCc}&Reply-To=${mailReply}&Mail-Reply-To=${mailReply}&Mail-Followup-To=${mailReply}&Subject=${subject}&body=${emailText}`;
  w.focus();
}
