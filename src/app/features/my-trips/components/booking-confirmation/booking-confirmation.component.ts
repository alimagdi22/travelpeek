import { Component, Input, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import {
  confirmationModel,
  IBaggageInformation,
  IFlight,
  IFlightDTO,
  ItinTotalFare,
  PassengersDetailsEntity,
} from 'rp-travel-ui';
import { BOOKING_CONFIRMATION_I18N } from './booking-confirmation.translations';

/**
 * Booking confirmation shown as a system message inside the chat.
 * Presentational only: it renders whatever confirmation payload it is given
 * (same shape as ConfirmationService.confirmationData) and calls no APIs.
 */
@Component({
  selector: 'app-booking-confirmation',
  standalone: false,
  templateUrl: './booking-confirmation.component.html',
  styleUrl: './booking-confirmation.component.scss',
})
export class BookingConfirmationComponent {
  @Input() confirmation: confirmationModel | null = null;

  private translate = inject(TranslateService);

  constructor() {
    this.translate.setTranslation('en', BOOKING_CONFIRMATION_I18N.en, true);
    this.translate.setTranslation('ar', BOOKING_CONFIRMATION_I18N.ar, true);
  }

  get passengers(): PassengersDetailsEntity[] {
    return this.confirmation?.passengersDetails || [];
  }

  get leadPassenger(): PassengersDetailsEntity | null {
    return this.passengers[0] || null;
  }

  get flights(): IFlight[] {
    return this.confirmation?.airItineraries?.[0]?.allJourney?.flights || [];
  }

  get baggages(): IBaggageInformation[] {
    return (this.confirmation?.airItineraries?.[0]?.baggageInformation || []).filter((b) => !!b?.baggage);
  }

  get totalFare(): ItinTotalFare | null {
    return this.confirmation?.airItineraries?.[0]?.itinTotalFare || null;
  }

  get totalAmount(): number {
    return (this.totalFare?.amount || 0) + (this.confirmation?.additionalServicesAmount || 0);
  }

  get airlineReference(): string {
    return this.flights[0]?.flightDTO?.[0]?.supplierRefID || '';
  }

  passengerName(passenger: PassengersDetailsEntity | null): string {
    if (!passenger) return '';
    const title = passenger.title ? `${passenger.title}. ` : '';
    return `${title}${passenger.firstName || ''} ${passenger.lastName || ''}`.trim();
  }

  firstSegment(flight: IFlight): IFlightDTO | null {
    return flight?.flightDTO?.[0] || null;
  }

  lastSegment(flight: IFlight): IFlightDTO | null {
    const segments = flight?.flightDTO || [];
    return segments[segments.length - 1] || null;
  }

  stopCodes(flight: IFlight): string {
    return (flight?.flightDTO || [])
      .slice(0, -1)
      .map((segment) => segment.arrivalTerminalAirport?.airportCode)
      .filter(Boolean)
      .join(', ');
  }

  stopsLabel(flight: IFlight): string {
    const stops = flight?.stopsNum || 0;
    if (!stops) return this.translate.instant('CHAT_CONFIRMATION.DIRECT');
    if (stops === 1) return this.translate.instant('CHAT_CONFIRMATION.STOP');
    return this.translate.instant('CHAT_CONFIRMATION.STOPS', { count: stops });
  }

  duration(minutes: number): string {
    const total = Math.max(0, Math.round(minutes || 0));
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    const h = this.translate.instant('CHAT_CONFIRMATION.HOUR_SHORT');
    const m = this.translate.instant('CHAT_CONFIRMATION.MINUTE_SHORT');
    if (hours && mins) return `${hours}${h} ${mins}${m}`;
    return hours ? `${hours}${h}` : `${mins}${m}`;
  }

  time(value: string | null | undefined): string {
    return this.format(value, { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  date(value: string | null | undefined): string {
    return this.format(value, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  private format(value: string | null | undefined, options: Intl.DateTimeFormatOptions): string {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    const locale = this.translate.currentLang === 'ar' ? 'ar' : 'en-US';
    return new Intl.DateTimeFormat(locale, { ...options, numberingSystem: 'latn' }).format(parsed);
  }
}
