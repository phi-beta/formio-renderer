/**
 * The service settings — the operator's own, not the form's.
 *
 * THE DEFECT THIS FIXES
 *
 * Two fields sat in the middle of the publish panel:
 *
 *   - "Form token (optional)";
 *   - "Service token (optional)";
 *
 * followed by three paragraphs about what a published form is. That
 * is a structural error, and the error is not that the fields are
 * there — it is WHERE they are.
 *
 * A person authoring a form should not have to read three paragraphs
 * about the difference between a service token and a form token to
 * find the button that publishes their form. The two tokens are the
 * OPERATOR's settings: they belong to the person running the studio
 * and the person running the service, not to the form.
 *
 * So they move here, into their own group, where a person who is
 * looking for them expects them, and a person who is NOT looking for
 * them does not meet them on the way to the publish button.
 *
 * THE SECURITY MODEL DOES NOT CHANGE
 *
 * This moves WHERE the fields are. It does not change what they do,
 * and it must not:
 *
 *   - the two tokens remain DISTINCT. A form token is not a service
 *     token, and a service token is not a form token;
 *   - the service token remains SESSION-ONLY. It lives in React state
 *     in the studio and is never written to storage — a token in
 *     local storage is a token in a file anyone can read;
 *   - the form token still travels in the published document's ACTION
 *     URL, which is the one place a static document can carry a
 *     value. It is never written into the document's content.
 *
 * The form token does reach the published document — in the action
 * URL, which is a property of the form, not of the page's content.
 * The service token must never appear in the published form at all.
 */

import type { ReactNode } from 'react';

/** Props for the service settings. */
export interface ServiceSettingsProps {
  /**
   * The service's own token.
   *
   * The service guards the endpoint that WRITES published files, so
   * a service with a token needs it here. The studio keeps it in
   * memory for the session; it is not written to storage, because a
   * token in local storage is a token in a file anyone can read.
   */
  serviceToken?: string | undefined;
  /**
   * The form's own token, which makes the form private.
   *
   * Empty means the form is open, which is what most forms want. A
   * form with a token only accepts submissions carrying it, and the
   * token travels in the published document's action URL - the one
   * place a static document can carry a value.
   */
  formToken?: string | undefined;
  /** Called when the form token changes. */
  onFormTokenChange: (token: string) => void;
  /** Called when the service token changes. */
  onServiceTokenChange: (token: string) => void;
}

/**
 * The service settings.
 *
 * Two token fields and the one sentence each needs. The explanation
 * of what a published form IS does not belong here — that belongs
 * with publishing, and it stays there.
 */
export function ServiceSettings({
  serviceToken,
  formToken,
  onServiceTokenChange,
  onFormTokenChange,
}: ServiceSettingsProps): ReactNode {
  return (
    <div className="fx-service-settings">
      {/*
        The two fields are labelled for what they DO, not for what
        they are called. "A service with a token guards publishing"
        tells a person what happens when they fill it in; "Service
        token" alone does not.
      */}
      {/*
        THE HINT IS NOT INSIDE THE LABEL.

        The house pattern elsewhere in the studio wraps the input AND
        its hint in one <label>. That makes the label's text - and so
        the input's ACCESSIBLE NAME - the label plus the hint:

          "Form token (optional) Makes this form private: only a
           submission carrying it is accepted..."

        A field whose accessible name is a paragraph is a field a
        screen-reader person has to listen to twice, and it is why the
        field could not be found by its label in a test.

        So the label is associated by ID and the hint is a SIBLING,
        referenced by aria-describedby. The name is the label; the
        hint is the description. They are different things and the
        markup says so.
      */}
      <div className="fx-field">
        <label className="fx-label" htmlFor="fx-service-settings-form-token">
          Form token (optional)
        </label>
        <input
          id="fx-service-settings-form-token"
          className="fx-input"
          type="password"
          value={formToken ?? ''}
          onChange={(event) => onFormTokenChange(event.target.value)}
          placeholder="leave empty for an open form"
          autoComplete="off"
          aria-describedby="fx-service-settings-form-hint"
        />
        <span className="fx-hint" id="fx-service-settings-form-hint">
          Makes this form private: only a submission carrying it is accepted. It
          travels in the published document&rsquo;s link, so share that link
          carefully.
        </span>
      </div>

      <div className="fx-field">
        <label className="fx-label" htmlFor="fx-service-settings-service-token">
          Service token (optional)
        </label>
        <input
          id="fx-service-settings-service-token"
          className="fx-input"
          type="password"
          value={serviceToken ?? ''}
          onChange={(event) => onServiceTokenChange(event.target.value)}
          placeholder="the service's own token, if it has one"
          autoComplete="off"
          aria-describedby="fx-service-settings-service-hint"
        />
        <span className="fx-hint" id="fx-service-settings-service-hint">
          Lets the studio publish through a service that guards its publishing
          endpoint. Kept for this session only &mdash; never written to
          storage.
        </span>
      </div>
    </div>
  );
}
