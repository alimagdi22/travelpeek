import { Component, Input, Output, EventEmitter, inject, OnInit, OnChanges, OnDestroy } from '@angular/core';
import { SharedService } from '../../shared.service';
import { FlightCheckoutApiService, FlightCheckoutService, FlightResultService, HomePageService, IAirItinerary } from 'rp-travel-ui';
import { Subscription } from 'rxjs';
import { toSelectedCurrency } from '../../utils/currency-exchange.util';
import { PaymentEventsService } from '../../../core/services/payment-events.service';

@Component({
  selector: 'app-secure-payment',
  standalone: false,
  templateUrl: './secure-payment.component.html',
  styleUrl: './secure-payment.component.scss'
})
export class SecurePaymentComponent implements OnInit, OnChanges, OnDestroy {
  @Input() amount: number = 1240;
  @Input() currency: string = 'AED';
  @Input() itinerary: IAirItinerary | null = null;
  @Input() gateways: any[] = [];

  @Output() paymentCompleted = new EventEmitter<{ method: string; amount: number; currency: string }>();

  sharedService = inject(SharedService);
  flightCheckoutService = inject(FlightCheckoutService);
  flightCheckoutServiceApi = inject(FlightCheckoutApiService);
  flightResultService = inject(FlightResultService);
  homePageService = inject(HomePageService);
  paymentEvents = inject(PaymentEventsService);

  private paymentLinkFailureSubscription!: Subscription;

  get selectedGateway(): any {
    return this.sharedService.selectedGateway;
  }

  ngOnInit() {
    this.autoSelectDefaultGateway();

    // Reset error states when payment card opens
    this.flightCheckoutService.paymentError = false;
    this.flightCheckoutService.selectedFlightError = false;

    this.paymentLinkFailureSubscription = this.flightCheckoutService.paymentLinkFailure.subscribe(() => {
      this.flightResultService.loading = false;
      this.sharedService.addMessage({
        sender: 'system',
        text: 'Booking/Payment failed. Please check your details or select a different payment method.'
      });
    });
  }

  ngOnChanges() {
    this.autoSelectDefaultGateway();
  }

  ngOnDestroy() {
    if (this.paymentLinkFailureSubscription) {
      this.paymentLinkFailureSubscription.unsubscribe();
    }
  }

  autoSelectDefaultGateway() {
    if (this.gateways && this.gateways.length > 0 && !this.selectedGateway) {
      const paytabs = this.gateways.find(g => this.getGatewayMethod(g).toLowerCase() === 'paytabscc');
      this.selectGatewayMethod(paytabs || this.gateways[0]);
    }
  }

  getGatewayMethod(gate: any): string {
    if (!gate) return '';
    return gate.PaymentMethod || gate.paymentMethod || '';
  }

  getGatewayImage(gate: any): string {
    if (!gate) return '';
    return gate.cardImg || gate.CardImg || '';
  }

  getGatewayAmount(gate: any): number {
    if (!gate) return 0;
    return gate.Amount !== undefined ? gate.Amount : (gate.amount || 0);
  }

  getGatewayType(gate: any): string {
    if (!gate) return '';
    return gate.GatewayType || gate.gatewayType || '';
  }

  selectGatewayMethod(gate: any) {
    this.sharedService.selectGatewayMethod(gate);
  }

  get extrasAmount(): number {
    return this.flightCheckoutService.serviceFees || 0;
  }

  get selectedExtraServices() {
    const selectedCodes = new Set(this.flightCheckoutService.selectedOfflineServices || []);
    return (this.flightCheckoutService.allOfflineServices || []).filter((service) =>
      selectedCodes.has(service.serviceCode)
    );
  }

  get flightFareAmount(): number {
    const selectedAmount = this.flightCheckoutService.selectedFlight?.airItineraryDTO?.itinTotalFare?.amount;
    if (typeof selectedAmount === 'number') {
      return Math.max(selectedAmount - this.extrasAmount, 0);
    }
    return this.amount;
  }

  get displayAmount(): number {
    const markup = this.selectedGateway ? this.getGatewayAmount(this.selectedGateway) : 0;
    const selectedAmount = this.flightCheckoutService.selectedFlight?.airItineraryDTO?.itinTotalFare?.amount;
    if (typeof selectedAmount === 'number') {
      return selectedAmount + markup;
    }
    return this.amount + this.extrasAmount + markup;
  }

  get fareCurrency(): string {
    return this.flightCheckoutService.selectedFlight?.airItineraryDTO?.itinTotalFare?.currencyCode
      || this.currency
      || this.homePageService.selectedCurrency?.Currency_Code
      || 'AED';
  }

  get extrasCurrency(): string {
    return this.flightCheckoutService.allOfflineServices?.[0]?.currency
      || this.fareCurrency;
  }

  get gatewayCurrency(): string {
    return this.selectedGateway?.Currency
      || this.homePageService.selectedCurrency?.Currency_Code
      || this.fareCurrency;
  }

  get selectedCurrencyCode(): string {
    return this.homePageService.selectedCurrency?.Currency_Code || 'AED';
  }

  get displayAmountInSelected(): number {
    const markup = this.selectedGateway ? this.getGatewayAmount(this.selectedGateway) : 0;
    const selectedAmount = this.flightCheckoutService.selectedFlight?.airItineraryDTO?.itinTotalFare?.amount;
    if (typeof selectedAmount === 'number') {
      return toSelectedCurrency(this.homePageService, selectedAmount, this.fareCurrency)
        + toSelectedCurrency(this.homePageService, markup, this.gatewayCurrency);
    }
    return toSelectedCurrency(this.homePageService, this.amount, this.currency)
      + toSelectedCurrency(this.homePageService, this.extrasAmount, this.extrasCurrency)
      + toSelectedCurrency(this.homePageService, markup, this.gatewayCurrency);
  }

  get payLaterSuccess() {
    return this.flightCheckoutService.payLaterSuccess;
  }

  get saveBookingLoader() {
    return this.flightCheckoutService.saveBookingLoadeer || this.flightCheckoutService.payLaterLoader;
  }

  /** In-chat checkout state (PaymentEvents flow). */
  get checkoutState() {
    return this.paymentEvents.state;
  }

  get payButtonDisabled(): boolean {
    return this.saveBookingLoader || this.payLaterSuccess === true || this.paymentEvents.isLocked;
  }

  get payButtonLabelKey(): string {
    switch (this.checkoutState) {
      case 'waiting':
        return 'CHAT_CHECKOUT.BTN_WAITING';
      case 'verifying':
        return 'CHAT_CHECKOUT.BTN_VERIFYING';
      case 'confirmed':
        return 'CHAT_CHECKOUT.BTN_DONE';
      case 'failed':
        return 'CHAT_CHECKOUT.BTN_RETRY';
      default:
        return 'FLIGHTS.COMPLETE_PAYMENT';
    }
  }

  completePayment() {
    if (!this.selectedGateway) return;

    // Set travellersDetails on the checkout service
    this.flightCheckoutService.travellersDetails = this.sharedService.travellersDetails;

    // Initialize selectedFlight just in case it wasn't set
    if (!this.flightCheckoutService.selectedFlight) {
      (this.flightCheckoutService as any).selectedFlight = {
        searchCriteria: {} as any,
        airItineraryDTO: this.itinerary!
      };
    }

    const currency = this.currency || this.homePageService.selectedCurrency?.Currency_Code || 'AED';
    const recommended = this.flightCheckoutService.recommendedOfflineService;
    const hasRecommended = !!(
      recommended &&
      this.flightCheckoutService.selectedOfflineServices?.includes(recommended.serviceCode)
    );
    const type = hasRecommended ? 'premium' : 'notPremium';
    const searchIdFull = (this.flightCheckoutService.selectedFlight as any)?.searchCriteria?.searchId || '';
    const pcc = searchIdFull.split('_')[1] || this.itinerary?.pcc || '';
    const brandId = -1;
    const gatewayType = this.getGatewayType(this.selectedGateway);

    this.flightResultService.loading = true;

    if (gatewayType === 'PayLater') {
      this.flightCheckoutService.processPayLater(
        currency,
        type,
        pcc,
        brandId
      );

      const checkInterval = setInterval(() => {
        if (!this.flightCheckoutService.payLaterLoader) {
          clearInterval(checkInterval);
          this.flightResultService.loading = false;
        }
      }, 200);
    } else {
      // In-chat checkout: the library opens the gateway in a new tab and the
      // PaymentEvents hub tells this chat when it is done (see PaymentEventsService).
      this.flightResultService.loading = false;
      void this.paymentEvents.startCheckout({
        gateway: this.selectedGateway,
        currency,
        type,
        pcc,
        brandId,
        payToken: '',
      });
    }
  }
}
