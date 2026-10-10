/**
 * Copyright (C) 2022-2026  The Software Heritage developers
 * See the AUTHORS file at the top-level directory of this distribution
 * License: GNU Affero General Public License version 3, or any later version
 * See top-level LICENSE file for more information
 */

import {initAccessibility} from 'admin-lte';
import {parseOneAddress, parseAddressList} from 'email-addresses';
import getUrls from 'get-urls';

import {
  csrfPost, errorMessageFromResponse, genLink, getHumanReadableDate,
  handleFetchError, validateUrl, textToHTML, dtUpdateSettings,
  updateFeedback, updateValidity, maybePrivateURL,
} from 'utils/functions';
import userRequestsFilterCheckboxFn from 'utils/requests-filter-checkbox.ejs';
import {dataTableCommonConfig} from 'utils/constants';
import forgeAddContactButtonTemplate from './contact-form-add.ejs';
import forgeDelContactEmailButtonTemplate from './contact-form-del-email.ejs';
import forgeDelContactURLButtonTemplate from './contact-form-del-url.ejs';
import actionsDefault from './create-request-default-actions.ejs';
import actionsDuplicate from './create-request-duplicate-actions.ejs';
import invalidEmailActions from './create-request-invalid-email-actions.ejs';
import invalidURLActions from './create-request-invalid-url-actions.ejs';

let requestBrowseTable;

let forgeContactEmailTemplate;
let forgeContactURLTemplate;

const addForgeCheckboxId = 'swh-add-forge-user-filter';
const userRequestsFilterCheckbox = userRequestsFilterCheckboxFn({
  'inputId': addForgeCheckboxId,
  'checked': false,
});

class EmptyGitLabError extends Error { }

function apiErrorGitLabInstance(api, apiIssue, error) {

  const errorMsg = `
    GET ${api}
    ${error}

    Remove all user/group/repo names.
    Remove everything after both of those.`
    .replace(/^\s+/, '').replace(/\n[ \t]+/g, '\n');
  const errorVal = `
    ${apiIssue}:

    ${errorMsg}`
    .replace(/^\s+/, '').replace(/\n[ \t]+/g, '\n');

  const errorTxt = errorMsg.replaceAll('\n\n', '\n');
  const errorHTML = textToHTML(errorTxt);

  $('#userMessage').text(apiIssue);
  $('#userMessageDetail').html(errorHTML);
  $('#userMessage').removeClass('text-bg-info');
  $('#userMessage').addClass('text-bg-danger');
  updateValidity($('#swh-input-forge-url').get(0), errorVal, true);
  throw error;
}

function emptyGitLabInstance(forgeTypeName, apiIssue) {
  const error = `${forgeTypeName} instance has no public projects`;
  $('#userMessage').text(apiIssue);
  $('#userMessageDetail').text(error);
  $('#userMessage').removeClass('text-bg-info');
  $('#userMessage').addClass('text-bg-danger');
  updateValidity($('#swh-input-forge-url').get(0), error, true);
  throw new EmptyGitLabError(error);
}

function nonEmptyGitLabInstance(forgeTypeName) {
  $('#userMessage').text(`${forgeTypeName} instance has public projects`);
  $('#userMessageDetail').empty();
  $('#userMessage').removeClass('text-bg-info');
  $('#userMessage').addClass('text-bg-success');
}

async function validateGitLabContents(forgeType) {
  class ForgeType {
    static forgeTypes = {
      gitlab: 'GitLab',
      heptapod: 'Heptapod',
    };
    toString() {
      return ForgeType.forgeTypes[forgeType] ?? 'GitLab-based';
    }
  }
  const forgeTypeName = new ForgeType();

  $('#userMessage').text(`${forgeTypeName} instance projects API loading`);
  $('#userMessageDetail').text('Checking available public projects');
  $('#userMessage').removeClass('text-bg-danger');
  $('#userMessage').removeClass('text-bg-success');
  $('#userMessage').addClass('text-bg-info');

  const url = $('#swh-input-forge-url').val().trim();
  const api = `${url}api/v4/projects?per_page=1`;
  const apiIssue = `${forgeTypeName} instance projects API issue`;
  try {
    const response = await fetch(api);
    if (!response.ok) {
      apiErrorGitLabInstance(api, apiIssue, `HTTP ${response.status} ${response.statusText}`);
    }
    const json = await response.json();
    if (Array.isArray(json)) {
      if (json.length === 0) {
        emptyGitLabInstance(forgeTypeName, apiIssue);
      } else {
        const isHeptapod = (forgeType === 'gitlab' && 'vcs_type' in json[0]);
        if (isHeptapod) {
          forgeType = 'heptapod';
          $('#swh-input-forge-type').val(forgeType);
        }
        nonEmptyGitLabInstance(forgeTypeName);
        if (isHeptapod) {
          $('#userMessageDetail').text('Corrected forge type to Heptapod');
        }
      }
    } else {
      apiErrorGitLabInstance(api, apiIssue, 'JSON data is not an array');
    }
  } catch (error) {
    if (error instanceof EmptyGitLabError) {
      // Not an API error
      throw error;
    } else {
      apiErrorGitLabInstance(api, apiIssue, error);
    }
  }
}

async function validateForgeContents() {
  const forgeType = $('#swh-input-forge-type').val();
  if (['gitlab', 'heptapod'].includes(forgeType)) {
    await validateGitLabContents(forgeType);
  }
}

export async function updateExistingForge() {
  const requestId = $('#requestId').val();

  try {
    $(this).find('#updateConfirm').prop('disabled', true);

    let update = $('#requestCreateForm').serializeArray();

    if (!$('#updateType').prop('checked')) {
      update = update.filter((item) => item.name !== 'forge_type');
    }
    if (!$('#updateEmails').prop('checked')) {
      update = update.filter((item) => item.name !== 'forge_contact_name');
      update = update.filter((item) => item.name !== 'forge_contact_email');
    }
    if (!$('#updateURLs').prop('checked')) {
      update = update.filter((item) => item.name !== 'forge_contact_url');
    }
    if (!$('#updateComment').prop('checked')) {
      update = update.filter((item) => item.name !== 'forge_contact_comment');
    }

    $('#userMessage').text(`Updating forge request #${requestId}`);
    $('#userMessageDetail').empty();
    $('#userMessage').removeClass('text-bg-danger');
    $('#userMessage').addClass('text-bg-info');

    const response = await csrfPost(Urls.api_1_add_forge_request_revise(requestId),
                                    {'Content-Type': 'application/x-www-form-urlencoded'},
                                    $.param(update));

    handleFetchError(response);

    $('#userMessage').text(`Updated forge request #${requestId}`);
    $('#userMessageDetail').empty();
    $('#userMessage').removeClass('text-bg-info');
    $('#userMessage').addClass('text-bg-success');

    $(this).find('#updateExpanded').collapse('hide');
    $(this).find('#updateConfirm').prop('disabled', false);
  } catch (e) {

    $(this).find('#updateConfirm').prop('disabled', false);
    if (e instanceof Response) {
      $('#userMessage').text(`Error updating forge request #${requestId}`);
      $('#userMessageDetail').text(`HTTP ${e.status} ${e.statusText}`);
      $('#userMessage').removeClass('text-bg-info');
      $('#userMessage').addClass('text-bg-success');
    } else {
      // Unknown exception, pass it through
      throw e;
    }

  }
}

export function clearMessage() {
  $('#userMessageActions').empty();
  $('#userMessageDetail').empty();
  $('#userMessage').empty();
  $('#userMessage').removeClass('text-bg-danger');
  $('#userMessage').removeClass('text-bg-success');
  $('#userMessage').removeClass('text-bg-info');
}

export function clearForm() {
  $('#requestCreateForm').trigger('reset');
  $('.forge_contact_email').remove();
  $('.forge_contact_url').remove();
  clearMessage();
}

async function addDuplicateForgeActions(errorRsp, errorMsg) {
  const requestIdRe = /^"Request for forge already exists \(id (\d+)\)"$/;
  let requestId = errorRsp.headers.get('X-SWH-AFNR') || errorMsg.match(requestIdRe)?.[1];
  if (!isNaN(requestId = parseInt(requestId)) && requestId) {
    try {
      $('#userMessageDetail').text(`Fetching forge request #${requestId}`);

      const response = await fetch(Urls.api_1_add_forge_request_get(requestId));
      handleFetchError(response);
      const data = await response.json();
      const forgeRequest = data.request;

      $('#userMessageDetail').empty();

      const oldType = forgeRequest.forge_type;
      const newType = $('#swh-input-forge-type').val();

      const comment = $('#swh-input-forge-comment').val();

      const findRequest = addForgeToParams(Urls.forge_add_list(), ['search']);
      const saveCode = addForgeToParams(Urls.origin_save_list(), ['origin_url', 'search']);
      const findCode = addForgeToParams(Urls.browse_search(), ['q']);

      $('#userMessageActions').replaceWith(actionsDuplicate({
        requestId,
        oldType,
        newType,
        findRequest,
        findCode,
        saveCode,
      }));

      if (oldType === newType && !comment) {
        $('#updateExpander').remove();
        $('#updateExpanded').remove();
      } else {
        if (oldType === newType) $('#updateType').remove();
        if (!comment) $('#updateComment').remove();
      }

      $('#userMessageActions')[0].scrollIntoView({behavior: 'smooth'});
    } catch (e) {
      if (e instanceof Response) {
        $('#userMessageDetail').text(`Failed to fetch request #${requestId}`);
      } else {
        // Unknown exception, pass it through
        throw e;
      }
    }
  }
}

function addDefaultActions() {
  const saveCode = addForgeToParams(Urls.forge_add_list(), ['search', 'origin_url']);
  const findCode = addForgeToParams(Urls.browse_search(), ['q']);
  $('#userMessageActions').replaceWith(actionsDefault({findCode, saveCode}));
}

function addForgeToParams(href, params) {
  const forgeUrl = $('#swh-input-forge-url').val();
  for (const param of params) {
    const url = new URL(href, window.location.origin);
    if (forgeUrl) url.searchParams.set(param, forgeUrl);
    else url.searchParams.delete(param);
    return url.href;
  }
}

export function onCreateRequestPageLoad() {
  $(() => {
    $('#requestCreateForm').on('submit', async function(event) {
      event.preventDefault();
      $(this).find('#swh-input-form-submit').prop('disabled', true);
      let keepMessageDetail = false;
      if ($('#swh-input-forge-validate').val() === 'on') {
        try {
          await validateForgeContents();
        } catch (error) {
          if (error instanceof EmptyGitLabError) {
            keepMessageDetail = true;
            $('#userMessageDetail').append('<br/>Suspended until public projects exist');
            $('<input type="hidden" name="new_status" value="SUSPENDED">').appendTo('form');
          } else {
            $('[name="new_status"]').remove();
            return;
          }
        }
      }
      try {
        const response = await csrfPost(Urls.api_1_add_forge_request_create(),
                                        {'Content-Type': 'application/x-www-form-urlencoded'},
                                        $(this).serialize());
        handleFetchError(response);
        if (!keepMessageDetail) {
          $('#userMessageDetail').empty();
        }
        $('#userMessage').text('Your request has been submitted');
        $('#userMessage').removeClass('text-bg-danger');
        $('#userMessage').addClass('text-bg-success');
        addDefaultActions();
        requestBrowseTable.draw(); // redraw the table to update the list
        $(this).find('#swh-input-form-submit').prop('disabled', false);
      } catch (errorResponse) {
        $('#userMessageDetail').empty();

        let errorMessage, errorReasons;
        const errorData = await errorResponse.json();
        // if (errorResponse.content_type === 'text/plain') { // does not work?
        if (errorResponse.status === 409) {
          errorMessage = errorData;
          updateFeedback({forge_url: [errorMessage]});
          addDuplicateForgeActions(errorResponse, errorMessage);
        } else { // assuming json response
          // const exception = errorData['exception'];
          [errorMessage, errorReasons] = errorMessageFromResponse(
            errorData, 'An unknown error occurred during the request creation');
          updateFeedback(errorReasons);
          addDefaultActions();
        }
        $('#userMessage').text(errorMessage);
        $('#userMessage').removeClass('text-bg-success');
        $('#userMessage').addClass('text-bg-danger');
        $(this).find('#swh-input-form-submit').prop('disabled', false);
      }
    });

    populateRequestBrowseList(); // Load existing requests

    $('.forge_contact_email').before(forgeAddContactButtonTemplate());
    forgeContactEmailTemplate = $('.forge_contact_email').remove();
    forgeContactURLTemplate = $('.forge_contact_url').remove();
  });
}

export function populateRequestBrowseList() {
  requestBrowseTable = $('#add-forge-request-browse')
    .on('error.dt', (e, settings, techNote, message) => {
      $('#add-forge-browse-request-error').text(message);
    })
    .DataTable(dtUpdateSettings({
      ...dataTableCommonConfig,
      retrieve: true,
      searching: true,
      // Layout configuration, see [1] for more details
      // [1] https://datatables.net/reference/option/dom
      dom: '<"row mb-2"<"col-sm-3"l><"col-sm-6 text-start user-requests-filter"><"col-sm-3"f>>' +
           '<"row"<"col-sm-12"tr>>' +
           '<"row mt-2"<"col-sm-5"i><"col-sm-7"p>>',
      ajax: {
        'url': Urls.add_forge_request_list_datatables(),
        data: (d) => {
          const checked = $(`#${addForgeCheckboxId}`).prop('checked');
          // If this function is called while the page is loading, 'checked' is
          // undefined. As the checkbox defaults to being checked, coerce this to true.
          if (swh.webapp.isUserLoggedIn() && (checked === undefined || checked)) {
            d.user_requests_only = '1';
          }
        },
      },
      initComplete: function() {
        if (swh.webapp.isUserLoggedIn()) {
          $('div.user-requests-filter').html(userRequestsFilterCheckbox);
          $(`#${addForgeCheckboxId}`).on('change', () => {
            requestBrowseTable.draw();
          });
          requestBrowseTable.draw();
        }
      },
      rowId: 'forge_url',
      columns: [
        {
          data: 'submission_date',
          name: 'submission_date',
          urlParam: 'date',
          render: getHumanReadableDate,
        },
        {
          data: 'forge_type',
          name: 'forge_type',
          urlParam: 'type',
          render: $.fn.dataTable.render.text(),
        },
        {
          data: 'forge_url',
          name: 'forge_url',
          urlParam: 'url',
          render: (data, type, row) => {
            const sanitizedURL = $.fn.dataTable.render.text().display(data);
            return genLink(sanitizedURL, type, true);
          },
        },
        {
          data: 'status',
          name: 'status',
          render: function(data, type, row, meta) {
            return swh.add_forge_now.formatRequestStatusName(data);
          },
        },
        {
          render: (data, type, row) => {
            if (row.status === 'FIRST_ORIGIN_LOADED') {
              const sanitizedURL = $.fn.dataTable.render.text().display(row.forge_url);
              let originsSearchUrl = `${Urls.browse_search()}?q=${encodeURIComponent(sanitizedURL)}`;
              originsSearchUrl += '&with_visit=true&with_content=true';
              return `<a href="${originsSearchUrl}" target="_blank" rel="noopener noreferrer" ` +
                     'class="swh-search-forge-origins" title="Search for origins listed from that forge">' +
                     '<i class="mdi mdi-magnify" aria-hidden="true"></i></a>';
            }
            return '';
          },
          orderable: false,
        },
      ],
      order: [[0, 'desc']],
    }));
}

function isGitHubUrl(url) {
  let originUrl;
  try {
    originUrl = new URL(url);
  } catch (_) {
    return false;
  }
  const hostname = originUrl.hostname;

  const github = ['github.com', 'www.github.com'];
  if (github.includes(hostname)) {
    return true;
  }

  const githubRe = new RegExp('(^|\\.)github\\.(com|org|io)$');
  if (githubRe.test(hostname)) {
    return true;
  }

  return false;
}

function isGitLabUrl(url) {
  let originUrl;
  try {
    originUrl = new URL(url);
  } catch (_) {
    return false;
  }
  const hostname = originUrl.hostname;

  const gitlab = ['gitlab.com', 'www.gitlab.com'];
  if (gitlab.includes(hostname)) {
    return true;
  }

  const gitlabRe = new RegExp('(^|\\.)gitlab\\.(com|org|io)$');
  if (gitlabRe.test(hostname)) {
    return true;
  }

  return false;
}

function isBitbucketUrl(url) {
  let originUrl;
  try {
    originUrl = new URL(url);
  } catch (_) {
    return false;
  }
  const hostname = originUrl.hostname;

  const bitbucket = ['bitbucket.org', 'www.bitbucket.org'];
  if (bitbucket.includes(hostname)) {
    return true;
  }

  const bitbucketRe = new RegExp('(^|\\.)bitbucket\\.(com|org|io)$');
  if (bitbucketRe.test(hostname)) {
    return true;
  }

  return false;
}

function isMissingSlash(url) {
  let originUrl;
  try {
    originUrl = new URL(url);
  } catch (_) {
    return false;
  }
  return originUrl.origin === url;
}

function RegExpX(re) {
  return RegExp(re.replace(/\s+|#.*/g, ''));
}

const bitbucketPathnameExtraRe = RegExpX(`
  /
  (
    (projects|users)
    (
      # end of URL path
    |
      /
      (
        # end of URL path
      |
        [^/]+
        (
          # end of URL path
        |
          /repos/[^/]+/browse
        )
      )
    )
  |
    repos(\\?.*)?
  |
    login
  |
    getting-started
  |
    about
  |
    plugins/servlet/search
  )$`);

const cgitPathnameExtraRe = RegExpX(`
  /
  (
    [^/]+/(refs|log|commit|diff|patch|stats|plain|snapshot)/.*
  )$`);

const cgitSearchExtraRe = RegExpX(`
  ^
  (
    \\?q=[^;&]+
  )$`);

const gerritPathnameExtraRe = RegExpX(`
  /
  (
    changes/.*
  |
    c/gerrit/\\+/\\d+.*
  |
    (q|login)/.*
  |
    Documentation/.*\\.html
  |
    admin/repos($|/.+)
  )$`);

const gitlabPathnameExtraRe = RegExpX(`
  /
  (
    explore
    (
      # end of URL path
    |
      /
      (
        projects
        (
          # end of URL path
        |
          /
          (trending|starred|topics)
        )
      |
        groups
      |
        catalog
      |
        snippets
      )
    )
  |
    help
    (
      # end of URL path
    |
      /
      (
        # end of URL path
      |
        .*\\.md
      )
    )
  |
    users/
    (
      sign_(in|up)
    |
      password/new
    )
  |
    [^/]+/([^/]+/)+(activity|container_registry)
  |
    [^/]+/([^/]+/)+-/(tree|commits?|archive|blob|raw|blame|network|wikis|issues?|
                      activity|project_members|labels|boards|milestones|merge_requests|
                      branches|tags|starrers|compare|snippets?|pipelines?|jobs?|pipeline_schedules?|
                      artifacts?|releases?|ml|environments?|incidents?|graphs|value_stream_analytics)/.*
  )$`);

const giteaPathnameExtraRe = RegExpX(`
  /
  (
    explore
    (
      # end of URL path
    |
      /
      (
        repos
      |
        users
      |
        organizations
      |
        code
      )
    )
  |
    user/(login|forgot_password)
  |
    [^/]+/([^/]+/)+
    (
      \\.rss
    |
      /
      (
        actions|activity|branches|commits?|src|compare|find|forks|issues|packages
        |projects|pulls|labels|milestones|releases|stars|tags|watchers|wiki
      )(|/.*)
    )
  )$`);

const gitilesSearchExtraRe = RegExpX(`
  ^
  (?i:
    \\?format=(HTML|TEXT|JSON)
  )$`);

const gitilesPathnameExtraRe = RegExpX(`
  /
  (
    login/.*
  |
    [^/]+/\\+
    (
      refs
    |
      /refs/(heads|tags)/.*
    |
      log
    |
      log/refs/(heads|tags)/.*
    |
      log/[a-f0-9]{40}(|/.*)
    |
      blame/[a-f0-9]{40}/.+
    |
      archive/refs/(heads|tags)/.*
    |
      archive/[a-f0-9]{40}\\.tar\\.gz
    |
      /[a-f0-9]{40}(|/.*|\\^|\\^/.*|\\^!|\\^!/.*)
    )
  )$`);

const gitwebSearchExtraRe = RegExpX(`
  (
    \\?
    (
      p=.*
    |
      a=project_list[&;].*
    |
      a=project_index
    |
      a=opml
    )
  )$`);

const grokmirrorPathnameExtraRe = RegExpX(`
  /
  (
    manifest(\\.js(\\.gz)?)?
  )$`);

const hgwebPathnameExtraRe = RegExpX(`
  /
  (
    archive/tip\\.(tar\\.(bz2|gz)|zip)
  |
    (atom-log|bookmarks|branches|tags)
  |
    help(/[a-z]+)?
  |
    (file|graph|rev|shortlog)/(tip|[a-f0-9]{12})(\\?revcount=\\d+)?
  |
    \\?sort=(contact|description|lastchange|name)
  )$`);

const pagurePathnameExtraRe = RegExpX(`
  /
  (
    (about|ssh_info|new_issue)
  |
    \\?(page=\\d+)?sorting=[^&]+
  |
    (users|groups|browse/projects/)(\\?(page=\\d+)?(&sorting=[^&]+)?)?
  |
    login/(\\?next=[^&]+)?
  |
    projects/[^/]+/%2A
  |
    branches\\?branchname=[^&]+
  |
    c/[a-f0-9]{40}\\?branch=[^&]+
  |
    commits/.*
  |
    (issues|pull-requests)(\\?.*)?
  |
    (forks|releases|stargazers/|stats)
  |
    (blob|raw)/[^/]+/.+
  |
    (blame|history)/[^?]+\\?identifier=[^&]+
  |
    tree/[^/]+(/.+)?
  |
    user/[^/]+
  |
    roadmap([/?].*)?
  |
    (issue|pull-request)/\\d+
  |
    fork/.*
  )$`);

const stagitPathnameExtraRe = RegExpX(`
  /
  (
    [^/]+/log\\.html
  |
    [^/]+/files\\.html
  |
    [^/]+/refs\\.html
  |
    [^/]+/file/.*\\.html
  |
    [^/]+/commit/[a-f0-9]{40}\\.html
  )$`);

function getUrlExtra(url) {
  let originUrl;
  try {
    originUrl = new URL(url);
  } catch (_) {
    return null;
  }
  let m = null;
  const forgeType = $('#swh-input-forge-type').val();
  if (forgeType === 'bitbucket') {
    m = bitbucketPathnameExtraRe.exec(originUrl.pathname);
  } else if (forgeType === 'cgit') {
    m = cgitPathnameExtraRe.exec(originUrl.pathname) ||
        cgitSearchExtraRe.exec(originUrl.search);
  } else if (forgeType === 'gerrit') {
    m = gerritPathnameExtraRe.exec(originUrl.pathname);
  } else if (['gitlab', 'heptapod'].includes(forgeType)) {
    m = gitlabPathnameExtraRe.exec(originUrl.pathname);
  } else if (['gogs', 'gitea', 'forgejo'].includes(forgeType)) {
    m = giteaPathnameExtraRe.exec(originUrl.pathname);
  } else if (forgeType === 'gitiles') {
    m = gitilesPathnameExtraRe.exec(originUrl.pathname) ||
        gitilesSearchExtraRe.exec(originUrl.search);
  } else if (forgeType === 'gitweb') {
    m = gitwebSearchExtraRe.exec(originUrl.search);
  } else if (forgeType === 'grokmirror') {
    m = grokmirrorPathnameExtraRe.exec(originUrl.pathname);
  } else if (forgeType === 'hgweb') {
    m = hgwebPathnameExtraRe.exec(originUrl.pathname);
  } else if (forgeType === 'pagure') {
    m = pagurePathnameExtraRe.exec(originUrl.pathname);
  } else if (forgeType === 'stagit') {
    m = stagitPathnameExtraRe.exec(originUrl.pathname);
  }
  return m ? m[1] : null;
}

export function validateForgeUrl(input) {
  let customValidity = '';
  if (!validateUrl(input.value.trim(), ['http:', 'https:'])) {
    customValidity = 'The provided forge URL is not valid.';
  }
  if (isGitHubUrl(input.value.trim())) {
    customValidity = 'The provided forge URL is on GitHub.\nUse Save code now instead.';
  }
  if (isGitLabUrl(input.value.trim())) {
    customValidity = 'The provided forge URL is on GitLab.\nUse Save code now instead.';
  }
  if (isBitbucketUrl(input.value.trim())) {
    customValidity = 'The provided forge URL is on Bitbucket.\nUse Save code now instead.';
  }
  if (isMissingSlash(input.value.trim())) {
    customValidity = 'The provided forge URL was not a canonical URL.\nAdd a forward slash character to the end.';
  }
  const extra = getUrlExtra(input.value.trim());
  if (extra) {
    customValidity = `
      The provided forge URL was not a base URL.

      Remove this string from the URL:

      ${extra}

      Remove all user/group/repo names.
      Remove everything after both of those.`
      .replace(/^\s+/, '').replace(/\n[ \t]+/g, '\n');
  }
  updateValidity(input, customValidity);
}

function addForgeContact(contact, deleteContact) {
  const uuid = crypto.randomUUID();
  contact.find('input').attr('id', (_, id) => `${id}-${uuid}`);
  contact.find('label').attr('for', (_, for_) => `${for_}-${uuid}`);
  contact.find('input').last().attr('required', true);
  contact.find('label').last().addClass('swh-required-label');
  deleteContact.find('button').attr('id', (_, id) => `${id}-${uuid}`);
  deleteContact.find('label').attr('for', (_, for_) => `${for_}-${uuid}`);
  contact.append(deleteContact);
  $('#forge_add_contacts').before(contact);
  return contact;
}

export function announceFormChanges(message) {
  // Re-initialise AdminLTE form accessibility
  // so that new form elements get feedback too.
  const a11y = initAccessibility();
  // Inform screen readers of the form changes
  a11y.announce(message);
}

export function deleteForgeContact(el) {
  el.closest('div.row').remove();
}

export function inputNoValidateContact(el) {
  const feedback = el.closest('.invalid-feedback');
  const input = $(feedback).prevAll('input').first().get(0);
  input.formNoValidate = true;
  updateValidity(input, '');
}

export function addForgeContactsFocus(el) {
  el.setSelectionRange(0, 0);
}

function addForgeContactEmail() {
  const contact = forgeContactEmailTemplate.clone();
  contact.find('.col-md-7').toggleClass('col-md-7 col-md-6');
  const deleteContact = $(forgeDelContactEmailButtonTemplate());
  return addForgeContact(contact, deleteContact);
}

export function addOneForgeContactEmail() {
  addForgeContactEmail();
  announceFormChanges('Added a forge contact email to the form');
}

export function inputContactEmail(ev, el, validate = true) {
  const contact = $(el).closest('.forge_contact_email');
  const name = contact.find('[name="forge_contact_name"]').get(0);
  const email = contact.find('[name="forge_contact_email"]').get(0);
  if (ev.inputType === 'insertFromPaste') {
    const address = parseOneAddress(ev.data);
    updateContactEmail(name, email, address);
    if (validate) {
      var report = validateContactName(name, email, true);
      validateContactEmail(email, report);
    }
  } else if (validate) {
    validateContactName(name, email);
    if (el === email) {
      validateContactEmail(email);
    }
  }
}

function validateContactName(name, email, report = false) {
  const nameNotEmailLink = 'Must not be emails or links.';
  const nameNotEmail = 'Must not be identical to email.';
  const nameValidity = [];
  if (name.validity.patternMismatch) {
    nameValidity.push(nameNotEmailLink);
  }
  if (name.value && name.value === email.value) {
    nameValidity.push(nameNotEmail);
  }
  return updateValidity(name, nameValidity.join('\n'), report);
}

function validateContactEmail(email, report = false) {
  const emailValid = 'Must be a valid email address.';
  const emailNotSubmitter = 'Should not be your email.';
  const emailValidity = [];
  let emailOverrideActions;
  if (email.validity.typeMismatch) {
    emailValidity.push(emailValid);
  } else if (email.value === $('#submitter_email').val()) {
    if (!email.formNoValidate) {
      emailValidity.push(emailNotSubmitter);
      emailOverrideActions = invalidEmailActions();
    }
  }
  report = updateValidity(email, emailValidity.join('\n'), report);
  if (emailOverrideActions) {
    $(email).nextAll('.invalid-feedback').first().append(emailOverrideActions);
  } else {
    email.formNoValidate = false;
  }
  return report;
}

export async function addForgeContactEmailsClick(el, create = addForgeContactEmail) {
  addForgeContactEmails(await navigator.clipboard.readText(), create);
  el.blur();
}

export function addForgeContactEmailsInput(ev, el, create = addForgeContactEmail, validate = true) {
  if (ev.inputType === 'insertFromPaste') {
    addForgeContactEmails(ev.data, create, validate);
  }
  el.value = el.defaultValue;
  el.setSelectionRange(0, 0);
  el.blur();
}

function addForgeContactEmails(emailsText, createContactEmail, validate) {
  var report = true;
  const addresses = parseAddressList(emailsText);
  if (Array.isArray(addresses) && addresses.length) {
    for (const address of addresses) {
      const contact = createContactEmail();
      const name = contact.find('[name="forge_contact_name"]').get(0);
      const email = contact.find('[name="forge_contact_email"]').get(0);
      updateContactEmail(name, email, address);
      if (validate) {
        report = validateContactName(name, email, report);
        report = validateContactEmail(email, report);
      }
    }
    announceFormChanges('Added some forge contact emails to the form');
  }
}

function updateContactEmail(name, email, address) {
  if (address) {
    if (name) name.value = address.name;
    if (email) email.value = address.address;
  }
}

function addForgeContactURL() {
  const contact = forgeContactURLTemplate.clone();
  contact.find('.col-md-12').toggleClass('col-md-12 col-md-11');
  const deleteContact = $(forgeDelContactURLButtonTemplate());
  return addForgeContact(contact, deleteContact);
}

export function addOneForgeContactURL() {
  addForgeContactURL();
  announceFormChanges('Added a forge contact URL to the form');
}

export function inputContactURL(ev, el, validate = true) {
  if (ev.inputType === 'insertFromPaste') {
    if (el.value.startsWith('www.')) {
      $(el).val((_, www) => `http://${www}`);
    }
    if (validate) {
      validateContactURL(el, true);
    }
  } else if (validate) {
    validateContactURL(el);
  }
}

function validateContactURL(url, report = false) {
  const urlNotPublic = 'Must be a public URL.';
  const urlNotWeb = 'Should be a http/https URL.';
  const urlValid = 'Must be a valid URL.';
  const urlValidity = [];
  let urlOverrideActions;
  if (url.validity.typeMismatch) {
    urlValidity.push(urlValid);
  } else if (url.value) {
    const parsedUrl = validateUrl(url.value);
    if (parsedUrl) {
      if (maybePrivateURL(parsedUrl)) {
        urlValidity.push(urlNotPublic);
      } else if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        if (!url.formNoValidate) {
          urlValidity.push(urlNotWeb);
          urlOverrideActions = invalidURLActions();
        }
      }
    } else {
      urlValidity.push(urlValid);
    }
  }
  report = updateValidity(url, urlValidity.join('\n'), report);
  if (urlOverrideActions) {
    $(url).nextAll('.invalid-feedback').first().append(urlOverrideActions);
  } else {
    url.formNoValidate = false;
  }
  return report;
}

export async function addForgeContactURLsClick(el, create = addForgeContactURL) {
  addForgeContactURLs(await navigator.clipboard.readText(), create);
  el.blur();
}

export function addForgeContactURLsInput(ev, el, create = addForgeContactURL, validate = true) {
  if (ev.inputType === 'insertFromPaste') {
    addForgeContactURLs(ev.data, create, validate);
  }
  el.value = el.defaultValue;
  el.setSelectionRange(0, 0);
  el.blur();
}

function addForgeContactURLs(urlsText, createContactURL, validate) {
  var report = true;
  const urls = getUrls(urlsText);
  if (urls instanceof Set && urls.size > 0) {
    for (const url of urls) {
      const contact = createContactURL();
      const contactURL = contact.find('[name="forge_contact_url"]').get(0);
      updateContactURL(contactURL, url);
      if (validate) {
        report = validateContactURL(contactURL, report);
      }
    }
    announceFormChanges('Added some forge contact URLs to the form');
  }
}

function updateContactURL(contactURL, url) {
  if (contactURL && url) {
    contactURL.value = url;
  }
}
