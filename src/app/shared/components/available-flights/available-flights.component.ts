import { Component, inject, Input, Output, EventEmitter, DestroyRef } from '@angular/core';
import { FlightCheckoutService, FlightResultService, IAirItinerary, IFlight } from 'rp-travel-ui';
import { SharedService } from '../../shared.service';
import { Subscription } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { formatFlightDateTime, localizeBaggageWeight, localizeCabinClass } from '../../utils/flight-display.util';

@Component({
  selector: 'app-available-flights',
  standalone: false,
  templateUrl: './available-flights.component.html',
  styleUrl: './available-flights.component.scss',
})
export class AvailableFlightsComponent {
  @Input() itineraries: IAirItinerary[] = [];
  @Input() showSelectButton = true;
  @Output() stopsTriggered = new EventEmitter<{ itinerary: IAirItinerary; index: number; isButtonShowed?: boolean }>();
  @Output() policyTriggered = new EventEmitter<IAirItinerary>();
  flightResultService = inject(FlightResultService);
  flightCheckoutService = inject(FlightCheckoutService);
  sharedService = inject(SharedService);
  private translate = inject(TranslateService);

  getOutboundFlight(itinerary: IAirItinerary): IFlight | null {
    return itinerary?.allJourney?.flights?.[0] ?? null;
  }

  getReturnFlight(itinerary: IAirItinerary): IFlight | null {
    const flights = itinerary?.allJourney?.flights;
    return flights && flights.length > 1 ? flights[1] : null;
  }

  getAirlineName(itinerary: IAirItinerary): string {
    const outbound = this.getOutboundFlight(itinerary);
    return outbound?.flightDTO?.[0]?.flightAirline?.airlineName ?? '';
  }

  getDeptCity(flight: IFlight): string {
    return flight?.flightDTO?.[0]?.departureTerminalAirport?.cityName ?? '';
  }

  getDeptCode(flight: IFlight): string {
    return flight?.flightDTO?.[0]?.departureTerminalAirport?.airportCode ?? '';
  }

  getArrCity(flight: IFlight): string {
    const segs = flight?.flightDTO;
    return segs && segs.length > 0
      ? (segs[segs.length - 1]?.arrivalTerminalAirport?.cityName ?? '')
      : '';
  }

  getArrCode(flight: IFlight): string {
    const segs = flight?.flightDTO;
    return segs && segs.length > 0
      ? (segs[segs.length - 1]?.arrivalTerminalAirport?.airportCode ?? '')
      : '';
  }

  getDeptDate(flight: IFlight): string {
    return flight?.flightDTO?.[0]?.departureDate ?? '';
  }

  getArrDate(flight: IFlight): string {
    const segs = flight?.flightDTO;
    return segs && segs.length > 0
      ? (segs[segs.length - 1]?.arrivalDate ?? '')
      : '';
  }

  formatFlightDate(value: string): string {
    return formatFlightDateTime(value, this.translate.currentLang);
  }

  getStopsLabel(flight: IFlight): string {
    const stops = flight?.stopsNum ?? 0;
    if (stops === 0) return this.translate.instant('FLIGHTS.DIRECT');
    if (stops === 1) return this.translate.instant('FLIGHTS.ONE_STOP');
    return this.translate.instant('FLIGHTS.N_STOPS', { count: stops });
  }

  getCabinClassLabel(flight: IFlight, itinerary: IAirItinerary): string {
    const cabin =
      flight?.flightDTO?.[0]?.flightInfo?.cabinClass ||
      itinerary?.cabinClass ||
      '';
    return localizeCabinClass(cabin, this.translate);
  }

  getWeight(flight: IFlight, itinerary: IAirItinerary): string {
    const segBaggage = flight?.flightDTO?.[0]?.segmentDetails?.baggage;
    if (segBaggage) return localizeBaggageWeight(segBaggage, this.translate);
    const baggageInfo = itinerary?.baggageInformation;
    if (baggageInfo && baggageInfo.length > 0) {
      return localizeBaggageWeight(baggageInfo[0].baggage ?? '', this.translate);
    }
    return '';
  }

  getTotalPrice(itinerary: IAirItinerary): number {
    return itinerary?.itinTotalFare?.amount ?? 0;
  }

  getCurrencyCode(itinerary: IAirItinerary): string {
    return itinerary?.itinTotalFare?.currencyCode ?? '';
  }

  openStops(itinerary: IAirItinerary, index: number) {
    this.stopsTriggered.emit({ itinerary, index });
  }

  selectFlight(itinerary: IAirItinerary) {
    if (!this.sharedService.hasWegoClickId()) {
      const searchId =
        this.sharedService.getSavedFlightSearchId() ||
        this.flightResultService.responseAi?.searchCriteria?.searchId ||
        this.flightResultService.response?.searchCriteria?.searchId ||
        '';
      if (searchId) {
        this.flightCheckoutService.getSelectedFlightData(
          searchId,
          itinerary.sequenceNum,
          itinerary.pKey,
          true,
          itinerary.pcc,
        );
      }
    }
    this.sharedService.setSelectedItinerary(itinerary);
  }

  showPolicyModal = false;
  isLoadingPolicy = false;
  selectedItineraryForPolicy: IAirItinerary | null = null;
  cancelPenalties: any[] = [];
  changePenalties: any[] = [];
  adminCharges: any[] = [];



  formatTransitTime(time: string | number): string {
    if (time === null || time === undefined) return '';

    if (typeof time === 'string' && time.includes(':')) {
      const parts = time.split(':');
      const hours = parseInt(parts[0], 10);
      const mins = parseInt(parts[1], 10);
      if (isNaN(hours) || isNaN(mins)) return '';
      if (hours === 0 && mins === 0) return '';
      if (hours === 0) return `${mins}m`;
      if (mins === 0) return `${hours}h`;
      return `${hours}h ${mins}m`;
    }

    const minutes = typeof time === 'string' ? parseInt(time, 10) : time;
    if (isNaN(minutes) || !minutes) return '';
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hrs === 0) return `${mins}m`;
    if (mins === 0) return `${hrs}h`;
    return `${hrs}h ${mins}m`;
  }
}
