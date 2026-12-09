import { Injectable, NgZone, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import * as signalR from '@microsoft/signalr';
import { firstValueFrom } from 'rxjs';
import {
  ConfirmationService,
  FlightCheckoutApiService,
  FlightCheckoutService,
  FlightResultService,
  HomePageService,
  confirmationModel,
  mergedGates,
} from 'rp-travel-ui';
import { SharedService } from '../../shared/shared.service';
import { envRP } from '../enviroments/roundpixel.env';
import { PAYMENT_EVENTS_I18N } from './payment-events.translations';

/**
 * In-chat checkout driven by the PaymentEvents service.
 *
 * Flow (see "دليل فريق الواجهة: ربط الشات بخدمة PaymentEvents"):
 *  0. Open the payment tab synchronously inside the click (browsers only allow window.open while
 *     the click's user activation is alive; after the API awaits it would be blocked).
 *  1. Save the booking (BookItinerary) -> HG + redirect token.
 *  2. POST /api/PayEvents/Subscribe -> hub token, connect to /hubs/payevents, GetSnapshot() == waiting.
 *  3. startPaymentProcess -> RedirectUrl, loaded into that tab (only then the "waiting" message is shown).
 *  4. On PaymentEventAvailable: Claim -> paymentresult -> PostProcessing -> BookingConfirmation,
 *     reporting each step with ReportProgress, then show the confirmation card in the chat.
 */
export type ChatCheckoutState =
  | 'idle'
  | 'saving'
  | 'waiting'
  | 'verifying'
  | 'confirmed'
  | 'failed'
  | 'elsewhere'
  | 'stuck'
  | 'support'
  | 'timeout';

export interface ChatCheckoutRequest {
  gateway: mergedGates;
  currency: string;
  type: string;
  pcc: string;
  brandId: number;
  payToken: string;
}

interface PaymentEventPayload {
  eventId: string;
  hint?: string;
  receivedAt?: string;
  rawQuery: string;
  params?: Record<string, string>;
}

const CLIENT_ID_KEY = 'tp_payevents_client_id';

class PopupBlockedError extends Error {
  constructor() {
    super('payment tab blocked by the browser');
  }
}

class TabClosedError extends Error {
  constructor() {
    super('payment tab was closed before the payment page loaded');
  }
}
const EVENT_TIMEOUT_MS = 15 * 60 * 1000;
const UNCONFIRMED_RETRY_DELAY_MS = 5000;
const UNCONFIRMED_RETRIES = 3;

@Injectable({ providedIn: 'root' })
export class PaymentEventsService {
  private readonly translate = inject(TranslateService);
  private readonly zone = inject(NgZone);
  private readonly sharedService = inject(SharedService);
  private readonly checkout = inject(FlightCheckoutService);
  private readonly checkoutApi = inject(FlightCheckoutApiService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly flightResult = inject(FlightResultService);
  private readonly home = inject(HomePageService);

  state: ChatCheckoutState = 'idle';
  hg = '';
  sid = '';

  private redirectToken = '';
  private claimId = '';
  private currentEventId = '';
  private connection: signalR.HubConnection | null = null;
  private processingEvent = false;
  private readonly handledEventIds = new Set<string>();
  private eventTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSaidKey = '';

  constructor() {
    this.translate.setTranslation('en', PAYMENT_EVENTS_I18N.en, true);
    this.translate.setTranslation('ar', PAYMENT_EVENTS_I18N.ar, true);
  }

  private get baseUrl(): string {
    return String(envRP.paymentEvents || '').replace(/\/+$/, '');
  }

  /** The payment button must stay disabled while a payment attempt is live or finished. */
  get isLocked(): boolean {
    return !['idle', 'failed'].includes(this.state);
  }

  get isBusy(): boolean {
    return this.state === 'saving' || this.state === 'verifying';
  }

  /** Entry point from the payment card. Must be called synchronously from the click handler. */
  async startCheckout(req: ChatCheckoutRequest): Promise<void> {
    if (this.isLocked) return;

    // Before the first await: this is the only moment the browser lets us open a tab.
    const tab = this.openPaymentTab();
    if (!tab) {
      this.setState('failed');
      this.checkout.paymentError = true;
      this.say('CHAT_CHECKOUT.OPEN_FAILED');
      return;
    }

    this.setState('saving');
    this.checkout.paymentError = false;
    this.checkout.selectedFlightError = false;
    this.checkout.saveBookingLoadeer = true;
    this.flightResult.loading = true;
    this.say('CHAT_CHECKOUT.PREPARING');

    try {
      if (!this.hg) {
        await this.saveBooking(req);
      }
      // Listen before the gateway can redirect to PayHook.
      await this.ensureSubscribed();
      if (this.state !== 'saving') {
        // GetSnapshot already moved us on (pending event / claimed elsewhere).
        this.closeTab(tab);
        return;
      }
      const url = await firstValueFrom(
        this.checkoutApi.startPaymentProcess(
          this.hg,
          this.sid,
          this.redirectToken,
          req.gateway.PaymentMethod,
          String(req.gateway.Amount ?? 0),
          req.gateway.GatewayType,
          'mop',
          req.payToken,
        ),
      );
      if (!url || typeof url !== 'string') {
        throw new Error('startPaymentProcess returned no redirect url');
      }
      if (tab.closed) {
        throw new TabClosedError();
      }
      if (!this.showInTab(tab, url)) {
        throw new PopupBlockedError();
      }
      // Only reached when the payment page is really loading in the new tab.
      this.setState('waiting');
      this.armTimers();
    } catch (err) {
      console.error('[chat checkout] failed to start payment', err);
      // Close the payment tab and bring the user back to the chat.
      this.closeTab(tab);
      this.focusChat();
      this.clearTimers();
      this.setState('failed');
      this.checkout.paymentError = true;
      this.say(
        err instanceof TabClosedError
          ? 'CHAT_CHECKOUT.TAB_CLOSED'
          : err instanceof PopupBlockedError
            ? 'CHAT_CHECKOUT.OPEN_FAILED'
            : 'CHAT_CHECKOUT.START_FAILED',
      );
    } finally {
      this.checkout.saveBookingLoadeer = false;
      this.flightResult.loading = false;
    }
  }

  /** Opens the payment tab with a loader page. Returns null when the browser blocked it. */
  private openPaymentTab(): Window | null {
    try {
      const tab = window.open('', '_blank');
      if (!tab) return null;
      tab.document.open();
      tab.document.write(this.loaderPage());
      tab.document.close();
      return tab;
    } catch (err) {
      console.error('[chat checkout] could not open payment tab', err);
      return null;
    }
  }

  /** Placeholder shown in the payment tab while the booking is saved and the gateway link is fetched. */
  private loaderPage(): string {
    const esc = (v: string) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
    const title = esc(this.translate.instant('CHAT_CHECKOUT.TAB_LOADING'));
    const hint = esc(this.translate.instant('CHAT_CHECKOUT.TAB_LOADING_HINT'));
    const dir = this.translate.currentLang === 'ar' ? 'rtl' : 'ltr';
    return (
      `<!doctype html><html lang="${this.translate.currentLang || 'en'}" dir="${dir}"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>` +
      `html,body{height:100%;margin:0}body{display:flex;align-items:center;justify-content:center;` +
      `font-family:Poppins,system-ui,-apple-system,"Segoe UI",sans-serif;background:#f6f8fc;color:#1f2937}` +
      `.box{text-align:center;padding:32px 40px;background:#fff;border-radius:16px;box-shadow:0 8px 32px rgba(0,74,198,.08)}` +
      `.spin{width:48px;height:48px;margin:0 auto 20px;border:4px solid #e3ecfb;border-top-color:#004ac6;border-radius:50%;` +
      `animation:s .9s linear infinite}@keyframes s{to{transform:rotate(360deg)}}` +
      `h1{font-size:18px;font-weight:600;margin:0 0 8px}p{font-size:14px;color:#5c6479;margin:0}</style></head>` +
      `<body><div class="box"><div class="spin"></div><h1>${title}</h1><p>${hint}</p></div></body></html>`
    );
  }

  /** Best effort: after closing the payment tab, bring the chat window to the front. */
  private focusChat(): void {
    try {
      window.focus();
    } catch {
      /* ignore */
    }
  }

  /** Loads the gateway redirect (URL or auto-submitting HTML) into the pre-opened tab. */
  private showInTab(tab: Window, url: string): boolean {
    if (tab.closed) return false;
    try {
      if (url.trim().startsWith('<')) {
        tab.document.open();
        tab.document.write(url);
        tab.document.close();
      } else {
        tab.location.href = url;
      }
      return true;
    } catch (err) {
      console.error('[chat checkout] could not load payment page into the tab', err);
      return false;
    }
  }

  private closeTab(tab: Window | null): void {
    try {
      if (tab && !tab.closed) tab.close();
    } catch {
      /* cross-origin after redirect: ignore */
    }
  }

  /** Clears everything (new chat / new booking). */
  reset(): void {
    this.clearTimers();
    const conn = this.connection;
    this.connection = null;
    if (conn) {
      conn.stop().catch(() => undefined);
    }
    this.state = 'idle';
    this.lastSaidKey = '';
    this.hg = '';
    this.sid = '';
    this.redirectToken = '';
    this.claimId = '';
    this.currentEventId = '';
    this.processingEvent = false;
    this.handledEventIds.clear();
  }

  // ── Step 2: save booking ──────────────────────────────────────────────────────

  private async saveBooking(req: ChatCheckoutRequest): Promise<void> {
    const selected = this.checkout.selectedFlight;
    if (!selected?.airItineraryDTO) {
      throw new Error('No selected flight to book');
    }
    // searchId of the flight the user selected in this chat (falls back to the saved search response).
    const searchId: string = selected.searchCriteria?.searchId || this.sharedService.getSavedFlightSearchId() || '';
    if (!searchId) {
      throw new Error('Selected flight has no searchId');
    }
    const providerKey = String(selected.airItineraryDTO.pKey ?? '');
    const pcc = req.pcc;
    const pos = this.home.pointOfSale?.country || 'KW';
    const language = selected.searchCriteria?.language || this.translate.currentLang || 'en';

    const body = this.checkout.generateSaveBookingBody(
      this.checkout.generateCheckoutDetails(req.currency),
      this.checkout.generateOfflineServices(req.type),
      searchId,
      selected.airItineraryDTO.sequenceNum,
      providerKey,
      pcc,
      '',
      this.home.pointOfSale?.ip || '00.00.000.000',
      pos,
      '',
      language,
      req.brandId,
    );

    const res = await firstValueFrom(this.checkoutApi.saveBooking(body));
    const link: string | null | undefined = res?.getPaymentViewResponse?.link;
    const hg: string | undefined = res?.savedBookingResponse?.hgNumber;
    if (!link || !hg) {
      throw new Error('saveBooking returned no payment link / HG');
    }
    this.hg = hg;
    this.sid = searchId;
    this.redirectToken = new URLSearchParams(link.split('?')[1] || '').get('tok') || '';
    this.checkout.HG = hg;
  }

  // ── Step 3: Subscribe + hub ───────────────────────────────────────────────────

  private async subscribe(): Promise<string> {
    const res = await fetch(`${this.baseUrl}/api/PayEvents/Subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      // sid = searchId of the selected flight, hg = hgNumber from the BookItinerary response.
      body: JSON.stringify({ sid: this.sid, hg: this.hg, clientId: this.clientId }),
    });
    if (!res.ok) {
      throw new Error(`Subscribe failed: ${res.status}`);
    }
    const body = await res.json();
    // Exact field name lives in docs/event-contract.md; accept the known variants.
    const token = body?.token ?? body?.accessToken ?? body?.access_token ?? body?.hubToken;
    if (!token || typeof token !== 'string') {
      throw new Error('Subscribe returned no hub token');
    }
    return token;
  }

  private async ensureSubscribed(): Promise<void> {
    if (!this.connection) {
      this.connection = new signalR.HubConnectionBuilder()
        .withUrl(`${this.baseUrl}/hubs/payevents`, {
          accessTokenFactory: () => this.subscribe(),
          withCredentials: false,
        })
        .withAutomaticReconnect([0, 2000, 5000, 10000, 20000, 30000])
        .configureLogging(signalR.LogLevel.Warning)
        .build();

      this.connection.on('PaymentEventAvailable', (evt: PaymentEventPayload) =>
        this.zone.run(() => void this.onPaymentEvent(evt)),
      );
      this.connection.on('PaymentEventClaimed', () => this.zone.run(() => this.onClaimedElsewhere()));
      this.connection.on('PaymentStateChanged', (payload: unknown) =>
        this.zone.run(() => this.onStateChanged(payload)),
      );
      this.connection.onreconnected(() => this.zone.run(() => void this.onReconnected()));
    }

    if (this.connection.state === signalR.HubConnectionState.Disconnected) {
      await this.connection.start();
    }
    await this.checkSnapshot();
  }

  private get clientId(): string {
    let id = '';
    try {
      id = sessionStorage.getItem(CLIENT_ID_KEY) || '';
      if (!id) {
        id = (crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);
        sessionStorage.setItem(CLIENT_ID_KEY, id);
      }
    } catch {
      id = id || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    return id;
  }

  private async checkSnapshot(): Promise<void> {
    if (!this.connection) return;
    const snapshot: any = await this.connection.invoke('GetSnapshot');
    const state = String(snapshot?.state ?? snapshot?.status ?? '').toLowerCase();
    const pending: PaymentEventPayload | null =
      snapshot?.event ?? snapshot?.pendingEvent ?? (snapshot?.eventId && snapshot?.rawQuery ? snapshot : null);

    if (pending?.eventId) {
      // An event arrived while we were disconnected (or before the subscription completed).
      void this.onPaymentEvent(pending);
      return;
    }
    // Live snapshot shape: { state, eventId, hint, claimedByMe, claimedByOther, lastOutcome, event }
    // states: waiting | claimed | pr_done | pp_started | pp_completed | confirmed | stuck
    if (snapshot?.claimedByOther && this.state !== 'confirmed') {
      this.onClaimedElsewhere();
    } else if (snapshot?.claimedByMe && !this.claimId && state && !['waiting', 'confirmed'].includes(state)) {
      // Same clientId (sessionStorage) but the claim was lost (page reload mid-flow).
      // We must not redo paymentresult/PostProcessing blindly, so hand over to support.
      this.clearTimers();
      this.stopForSupport(`claim lost in state ${state}`);
      return;
    }
    if (state && state !== 'waiting') {
      this.onStateChanged(state);
    }
  }

  private async onReconnected(): Promise<void> {
    try {
      if (this.claimId && this.connection) {
        await this.connection.invoke('ResumeClaim', this.claimId);
      }
      await this.checkSnapshot();
    } catch (err) {
      console.error('[chat checkout] reconnect handling failed', err);
    }
  }

  // ── Step 5: event -> Claim -> paymentresult -> PostProcessing -> BookingConfirmation ──

  private async onPaymentEvent(evt: PaymentEventPayload): Promise<void> {
    if (!evt?.eventId || !this.connection || this.processingEvent) return;
    // The hub re-delivers the same eventId when the claiming tab vanished and its lease expired
    // (state goes back to "pending"). Only in the "elsewhere" state may we take it over.
    if (this.handledEventIds.has(evt.eventId) && this.state !== 'elsewhere') return;
    this.handledEventIds.add(evt.eventId);
    this.processingEvent = true;
    this.clearTimers();
    this.setState('verifying');
    this.flightResult.loading = true;
    this.say('CHAT_CHECKOUT.VERIFYING');

    try {
      // 1) Lock: only one chat tab may continue.
      const claim: any = await this.connection.invoke('Claim', evt.eventId);
      if (!claim?.granted) {
        // Allow a later re-delivery of this event to be processed if the other tab gives up.
        this.handledEventIds.delete(evt.eventId);
        this.onClaimedElsewhere();
        return;
      }
      this.claimId = claim.claimId;
      this.currentEventId = evt.eventId;

      // 2) paymentresult with the raw query exactly as delivered.
      const pr: any = await firstValueFrom(this.confirmation.api.getPaymentResult(evt.rawQuery));
      if (pr?.Status !== 0) {
        await this.report('paymentresult_done', 'failed');
        this.setState('failed');
        this.say('CHAT_CHECKOUT.PAYMENT_FAILED');
        return;
      }
      const postPayment: string | undefined = pr?.paymentResult?.PostPayment;
      const hgToken: string | undefined = pr?.HGToken;
      if (!postPayment || !hgToken) {
        this.stopForSupport('paymentresult is missing PostPayment or HGToken');
        return;
      }
      await this.report('paymentresult_done', 'ok');

      // 3) PostProcessing: exactly once, only after pp_started is acknowledged.
      const started: any = await this.report('pp_started');
      if (started && started.ok === false) {
        this.stopForSupport('pp_started was not acknowledged');
        return;
      }
      let ppOk = false;
      try {
        const pp: any = await firstValueFrom(this.confirmation.api.PostProcessing(hgToken, postPayment));
        ppOk = (pp?.Status ?? pp?.status) === 0;
      } catch (err) {
        console.error('[chat checkout] PostProcessing failed', err);
      }
      await this.report('pp_completed', ppOk ? 'ok' : 'error');
      if (!ppOk) {
        this.stopForSupport('PostProcessing did not succeed');
        return;
      }

      // 4) BookingConfirmation (read only; the API wrapper already retries 3 times).
      let confirmationData = await this.fetchConfirmation(hgToken);
      await this.report('confirmed', 'ok');
      this.setState('confirmed');

      if (this.isUnconfirmed(confirmationData)) {
        this.say('CHAT_CHECKOUT.TICKET_PENDING', { hg: this.hg });
        confirmationData = await this.retryUntilConfirmed(hgToken, confirmationData);
      } else {
        this.say('CHAT_CHECKOUT.CONFIRMED', { hg: this.hg, pnr: confirmationData?.pnr || '-' });
      }
      this.showConfirmationCard(confirmationData);
    } catch (err) {
      console.error('[chat checkout] confirmation flow failed', err);
      this.stopForSupport('unexpected error');
    } finally {
      this.processingEvent = false;
      this.flightResult.loading = false;
      if (this.state === 'confirmed') {
        this.disconnect();
      }
    }
  }

  private async fetchConfirmation(hgToken: string): Promise<confirmationModel> {
    return firstValueFrom(this.confirmation.api.getConfirmation(this.hg, this.sid, hgToken));
  }

  private isUnconfirmed(data: confirmationModel | null | undefined): boolean {
    return String(data?.status || '').toLowerCase() === 'unconfirmed';
  }

  private async retryUntilConfirmed(hgToken: string, last: confirmationModel): Promise<confirmationModel> {
    let data = last;
    for (let i = 0; i < UNCONFIRMED_RETRIES && this.isUnconfirmed(data); i++) {
      await new Promise((resolve) => setTimeout(resolve, UNCONFIRMED_RETRY_DELAY_MS));
      try {
        data = await this.fetchConfirmation(hgToken);
      } catch (err) {
        console.error('[chat checkout] BookingConfirmation retry failed', err);
      }
    }
    return data;
  }

  private showConfirmationCard(data: confirmationModel): void {
    this.sharedService.addMessage({
      sender: 'system',
      text: '',
      isConfirmation: true,
      confirmation: data,
    });
  }

  /**
   * ReportProgress(eventId, claimId, step, result). The hub always expects 4 arguments:
   * steps without an outcome (pp_started) take `null`, the server rejects a 3-argument call.
   * Verified against the live service: paymentresult_done ok|failed, pp_started null,
   * pp_completed ok|error, confirmed ok.
   */
  private report(step: string, result: string | null = null): Promise<any> {
    if (!this.connection || !this.currentEventId || !this.claimId) {
      return Promise.resolve(null);
    }
    return this.connection.invoke('ReportProgress', this.currentEventId, this.claimId, step, result).catch((err: unknown) => {
      console.error(`[chat checkout] ReportProgress(${step}) failed`, err);
      return null;
    });
  }

  private stopForSupport(reason: string): void {
    console.error('[chat checkout] stopping, contact support:', reason);
    this.setState('support');
    this.say('CHAT_CHECKOUT.CONTACT_SUPPORT', { hg: this.hg });
  }

  private onClaimedElsewhere(): void {
    // PaymentEventClaimed (pushed to the other tabs) can arrive before our own denied Claim reply.
    if (this.state === 'confirmed' || this.state === 'elsewhere') return;
    this.clearTimers();
    this.setState('elsewhere');
    this.say('CHAT_CHECKOUT.ELSEWHERE');
  }

  /** PaymentStateChanged payload (verified live): { state, eventId }. */
  private onStateChanged(payload: unknown): void {
    const raw: any = payload;
    const state = String(raw?.state ?? raw?.status ?? raw ?? '').toLowerCase();
    if (state === 'pending' && this.state === 'elsewhere') {
      // The claiming tab's lease expired; the hub re-offers the event (PaymentEventAvailable follows).
      // Fetch the snapshot too in case that push was missed.
      void this.checkSnapshot().catch(() => undefined);
      return;
    }
    if (state === 'stuck') {
      this.clearTimers();
      this.setState('stuck');
      this.say('CHAT_CHECKOUT.STUCK', { hg: this.hg });
    } else if (state === 'confirmed' && this.state === 'elsewhere') {
      this.setState('confirmed');
      this.say('CHAT_CHECKOUT.CONFIRMED_ELSEWHERE');
      this.disconnect();
    }
  }

  // ── Timeouts ──────────────────────────────────────────────────────────────────

  private armTimers(): void {
    this.clearTimers();
    this.eventTimeoutTimer = setTimeout(() => this.onTimeout(), EVENT_TIMEOUT_MS);
  }

  private onTimeout(): void {
    this.zone.run(() => {
      if (this.state !== 'waiting') return;
      this.clearTimers();
      this.setState('timeout');
      this.connection?.invoke('ReportTimeout').catch((err: unknown) => {
        console.error('[chat checkout] ReportTimeout failed', err);
      });
      this.say('CHAT_CHECKOUT.TIMEOUT', { hg: this.hg });
    });
  }

  private clearTimers(): void {
    if (this.eventTimeoutTimer) {
      clearTimeout(this.eventTimeoutTimer);
      this.eventTimeoutTimer = null;
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  private disconnect(): void {
    this.clearTimers();
    const conn = this.connection;
    this.connection = null;
    if (conn) {
      conn.stop().catch(() => undefined);
    }
  }

  private setState(state: ChatCheckoutState): void {
    this.state = state;
  }

  private say(key: string, params?: Record<string, unknown>): void {
    // The chat only de-duplicates against the last rendered bubble; a message queued behind a
    // still-typing bubble can slip through, so never post the same status twice in a row.
    if (key === this.lastSaidKey) return;
    this.lastSaidKey = key;
    this.sharedService.addMessage({
      sender: 'system',
      text: this.translate.instant(key, params),
    });
  }
}
