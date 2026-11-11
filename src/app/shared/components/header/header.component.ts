import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import {
  currencyModel,
  FlightResultService,
  HomePageService,
  UserProfileService,
} from 'rp-travel-ui';
import { Subscription } from 'rxjs';
import { CURRENCY_DEFAULT } from '../../../core/constants/default-currency';
import { AppLanguage, LanguageService } from '../../../core/services/language.service';
import { SharedService } from '../../shared.service';

@Component({
  selector: 'app-header',
  standalone: false,
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent implements OnInit, OnDestroy {
  homePageService = inject(HomePageService);
  flightResult = inject(FlightResultService);
  router = inject(Router);
  platformId = inject(PLATFORM_ID);
  isBrowser = isPlatformBrowser(this.platformId);

  // @HostBinding('style.display')
  // get hostDisplay(): string {
  //   return this.isMyTrips ? 'none' : 'block';
  // }
  subscription = new Subscription();
  profileService = inject(UserProfileService);
  sharedService = inject(SharedService);
  languageService = inject(LanguageService);
  private cdr = inject(ChangeDetectorRef);
  successLogin = false;
  public selectedCurrency: currencyModel = CURRENCY_DEFAULT;
  isMobileMenuOpen = false;
  isCurrencyPopupOpen = false;

  toggleMobileMenu() {
    this.isMobileMenuOpen = !this.isMobileMenuOpen;
    this.updateBodyOverflow();
  }

  closeMobileMenu() {
    this.isMobileMenuOpen = false;
    this.updateBodyOverflow();
  }

  toggleCurrencyPopup() {
    this.isCurrencyPopupOpen = !this.isCurrencyPopupOpen;
    this.updateBodyOverflow();
  }

  closeCurrencyPopup() {
    this.isCurrencyPopupOpen = false;
    this.updateBodyOverflow();
  }

  selectCurrencyMobile(currency: currencyModel) {
    this.updateCurrency(currency);
    this.closeCurrencyPopup();
    this.closeMobileMenu();
  }

  private updateBodyOverflow() {
    if (this.isBrowser && typeof document !== 'undefined') {
      const lockScroll = this.isMobileMenuOpen || this.isCurrencyPopupOpen;
      document.body.style.overflow = lockScroll ? 'hidden' : '';
    }
  }

  ngOnInit(): void {
    const storedCurrency = this.isBrowser ? sessionStorage.getItem('curr') : null;
    this.homePageService.getCurrency(storedCurrency || CURRENCY_DEFAULT.Currency_Code);
    this.homePageService.getPointOfSale();
    if (!storedCurrency) {
      this.sharedService.setSelectedCurrency(this.selectedCurrency);
    }
    this.subscription.add(
      this.homePageService.notify.subscribe(() => this.syncSelectedCurrency()),
    );
    this.subscription.add(
      this.sharedService.currencyChanged$.subscribe(() => this.cdr.markForCheck()),
    );
    this.subscription.add(
      this.profileService.notify.subscribe((status) => {
        status === 0 ? (this.successLogin = true) : (this.successLogin = false);
      }),
    );
    if (this.isBrowser && localStorage.getItem('token')) {
      this.profileService.getUserProfile();
      this.flightResult.getSearchHistory();
    }
  }

  navigateHome() {
    this.router.navigate(['/']);
  }

  get isSupportActive(): boolean {
    return (
      this.router.url.startsWith('/support') ||
      this.router.url.startsWith('/legal')
    );
  }

  get isMyTripsActive(): boolean {
    return this.router.url.startsWith('/my-trips');
  }

  get isMyTrips(): boolean {
    return this.router.url.includes('my-trips');
  }

  get isExploreActive(): boolean {
    return (
      this.router.url === '/' ||
      this.router.url.startsWith('/explore') ||
      this.router.url === ''
    );
  }

  setLanguage(lang: AppLanguage) {
    this.languageService.setLanguage(lang);
  }

  updateCurrency(currency: currencyModel) {
    this.sharedService.setSelectedCurrency(currency);
    this.flightResult.updateCurrencyCode(currency.Currency_Code);
  }

  private syncSelectedCurrency() {
    const storedCode = this.isBrowser ? sessionStorage.getItem('curr') : null;
    const code = String(
      storedCode || this.homePageService.selectedCurrency?.Currency_Code || CURRENCY_DEFAULT.Currency_Code,
    )
      .trim()
      .toUpperCase();
    const match = this.homePageService.allCurrency?.find(
      (currency) => currency.Currency_Code?.toUpperCase() === code,
    );
    if (match) {
      this.sharedService.setSelectedCurrency(match);
    }
  }

  logout() {
    if (this.isBrowser) {
      localStorage.removeItem('token');
      localStorage.removeItem('tokenHash');
    }
    this.successLogin = false;
    this.router.navigate(['/login']);
  }

  onSelectQuery(item: any) {
    this.sharedService.triggerSelectQuery(item);
    this.closeMobileMenu();
  }

  get searchHistory(): any[] {
    const res = this.flightResult.searchHistoryResponse;
    return res && res.success && res.data ? res.data : [];
  }

  get isLoggedIn(): boolean {
    return this.isBrowser && !!localStorage.getItem('token');
  }


  ngOnDestroy(): void {
    this.subscription.unsubscribe();
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }
}
