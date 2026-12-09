import { Component, OnDestroy, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { envRP } from '../../core/enviroments/roundpixel.env';
import { PAYMENT_RETURN_I18N } from './payment-return.translations';

type ReturnState = 'sending' | 'done' | 'error' | 'missing';

/**
 * Landing page of the payment tab after the gateway redirect:
 *   /paymentresult?HG=…&sid=…&sc=…&tok=…&tap_id=…
 *
 * It forwards those parameters to the PaymentEvents PayHook, which fires the
 * PaymentEventAvailable event to the chat tab (where paymentresult / PostProcessing /
 * BookingConfirmation run), shows a short "thank you" and closes this tab.
 */
@Component({
  standalone: false,
  selector: 'app-payment-return',
  templateUrl: './payment-return.component.html',
  styleUrls: ['./payment-return.component.scss'],
})
export class PaymentReturnComponent implements OnInit, OnDestroy {
  state: ReturnState = 'sending';
  hg = '';
  countdown = 3;
  /** window.close() did nothing (tab not opened by script): show the manual instructions. */
  closeFailed = false;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private timers: ReturnType<typeof setTimeout>[] = [];

  get dir(): 'rtl' | 'ltr' {
    return this.translate.currentLang === 'ar' ? 'rtl' : 'ltr';
  }

  ngOnInit(): void {
    this.translate.setTranslation('en', PAYMENT_RETURN_I18N.en, true);
    this.translate.setTranslation('ar', PAYMENT_RETURN_I18N.ar, true);
    if (!this.translate.currentLang) {
      this.translate.use('en');
    }
    if (!this.isBrowser) return;

    const params = this.route.snapshot.queryParamMap;
    this.hg = params.get('HG') || '';
    const sid = params.get('sid') || '';
    if (!this.hg || !sid) {
      this.state = 'missing';
      return;
    }

    // Forward everything the gateway sent; HG, sid, sc, tok and tap_id are always present.
    const query = new URLSearchParams();
    for (const key of params.keys) {
      query.set(key, params.get(key) ?? '');
    }
    for (const key of ['HG', 'sid', 'sc', 'tok', 'tap_id']) {
      if (!query.has(key)) query.set(key, '');
    }

    // Keep the redirect token out of the address bar and history.
    try {
      history.replaceState(null, '', location.pathname);
    } catch {
      /* ignore */
    }

    const baseUrl = String(envRP.paymentEvents || '').replace(/\/+$/, '');
    void this.fireHook(`${baseUrl}/api/PayHook?${query.toString()}`);
  }

  ngOnDestroy(): void {
    this.timers.forEach((t) => clearTimeout(t));
  }

  backToChat(): void {
    void this.router.navigateByUrl('/my-trips');
  }

  closeNow(): void {
    this.closeTab();
  }

  // ── PayHook ───────────────────────────────────────────────────────────────────

  private async fireHook(url: string): Promise<void> {
    const init: RequestInit = { method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'follow' };
    try {
      const res = await fetch(url, { ...init, mode: 'cors' });
      if (res.ok) {
        this.finish();
      } else {
        console.error('[payment return] PayHook answered', res.status);
        this.state = 'error';
      }
      return;
    } catch (err) {
      // PayHook sends no CORS headers, so the browser hides its response (the request itself
      // was still delivered). Send it once more opaquely: a rejection here means the service
      // was not reachable at all. Duplicate hits are collapsed server-side into one event.
      console.warn('[payment return] PayHook response not readable cross-origin, retrying opaque', err);
    }
    try {
      await fetch(url, { ...init, mode: 'no-cors' });
      this.finish();
    } catch (err) {
      console.error('[payment return] PayHook request failed', err);
      this.state = 'error';
    }
  }

  // ── Thank-you + close ─────────────────────────────────────────────────────────

  private finish(): void {
    this.state = 'done';
    this.countdown = 3;
    const tick = () => {
      if (this.countdown > 1) {
        this.countdown -= 1;
        this.timers.push(setTimeout(tick, 1000));
      } else {
        this.closeTab();
      }
    };
    this.timers.push(setTimeout(tick, 1000));
  }

  private closeTab(): void {
    try {
      window.close();
    } catch {
      /* ignore */
    }
    // A tab the user opened themselves cannot be closed by script: tell them what to do.
    this.timers.push(
      setTimeout(() => {
        if (!window.closed) this.closeFailed = true;
      }, 400),
    );
  }
}
