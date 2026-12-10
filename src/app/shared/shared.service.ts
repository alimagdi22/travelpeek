import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, Subject, concat, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { currencyModel, HomePageService } from 'rp-travel-ui';

@Injectable({
  providedIn: 'root',
})
export class SharedService {
  private http = inject(HttpClient);
  private homePageService = inject(HomePageService);
  conversationId: string | null = null;

  constructor() {}

  private userSubject = new BehaviorSubject<any>(null);
  private searchQuerySubject = new BehaviorSubject<string | null>(null);
  private selectedItinerarySubject = new BehaviorSubject<any>(null);
  private messageSubject = new Subject<any>();
  private currencyChanged = new Subject<currencyModel>();

  user$ = this.userSubject.asObservable();
  searchQuery$ = this.searchQuerySubject.asObservable();
  selectedItinerary$ = this.selectedItinerarySubject.asObservable();
  message$ = this.messageSubject.asObservable();
  currencyChanged$ = this.currencyChanged.asObservable();

  travellersDetails: any = {
    contactDetails: null,
    travellers: {}
  };

  selectedGateway: any = null;

  wegoParams: {
    wego_click_id?: string;
    sid?: string;
    searchId?: string;
    pcc?: string;
    sequenceNum?: number;
    pkey?: string;
    utm_source?: string;
    utm_medium?: string;
  } | null = null;

  setWegoParams(params: SharedService['wegoParams']) {
    this.wegoParams = params;
  }

  getWegoClickId(): string {
    return String(this.wegoParams?.wego_click_id || '').trim();
  }

  hasWegoClickId(): boolean {
    return !!this.getWegoClickId();
  }

  clearWegoParams() {
    this.wegoParams = null;
  }

  setSelectedCurrency(currency: currencyModel | null | undefined): boolean {
    if (!currency?.Currency_Code) return false;
    this.homePageService.selectedCurrency = currency;
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem('curr', String(currency.Currency_Code).replaceAll('"', ' '));
    }
    this.currencyChanged.next(currency);
    return true;
  }

  selectGatewayMethod(gate: any) {
    this.selectedGateway = gate || null;
  }

  clearSelectedGateway() {
    this.selectedGateway = null;
  }

  get selectedGatewayAmount(): number {
    const gate = this.selectedGateway;
    if (!gate) return 0;
    const amount = gate.Amount ?? gate.amount;
    return typeof amount === 'number' ? amount : Number(amount) || 0;
  }

  private lastSmartAssistantSnapshot: {
    comparisonFlights: any[];
    recommendationSummary: string;
    isRoundTrip: boolean;
    recommendedFlight?: any;
  } | null = null;

  setUser(user: any) {
    this.userSubject.next(user);
  }

  setSearchQuery(query: string) {
    this.searchQuerySubject.next(query);
  }

  getSearchQuery(): string | null {
    return this.searchQuerySubject.getValue();
  }

  clearSearchQuery() {
    this.searchQuerySubject.next(null);
  }

  private pendingVoiceFile: File | null = null;
  private pendingVoiceTranscript = '';

  setPendingVoiceSearch(file: File | null, transcript = '') {
    this.pendingVoiceFile = file;
    this.pendingVoiceTranscript = transcript.trim();
  }

  consumePendingVoiceSearch(): { file: File | null; transcript: string } {
    const file = this.pendingVoiceFile;
    const transcript = this.pendingVoiceTranscript;
    this.pendingVoiceFile = null;
    this.pendingVoiceTranscript = '';
    return { file, transcript };
  }

  setSelectedItinerary(itinerary: any) {
    this.selectedItinerarySubject.next(itinerary);
  }

  getSelectedItinerary() {
    return this.selectedItinerarySubject.getValue();
  }

  saveSmartAssistantSnapshot(snapshot: {
    comparisonFlights: any[];
    recommendationSummary?: string;
    isRoundTrip?: boolean;
    recommendedFlight?: any;
  }) {
    const comparisonFlights = Array.isArray(snapshot?.comparisonFlights)
      ? snapshot.comparisonFlights.filter(Boolean).slice(0, 5)
      : [];
    if (!comparisonFlights.length && !snapshot?.recommendationSummary && !snapshot?.recommendedFlight) {
      return;
    }
    this.lastSmartAssistantSnapshot = {
      comparisonFlights,
      recommendationSummary: snapshot.recommendationSummary || '',
      isRoundTrip: !!snapshot.isRoundTrip,
      recommendedFlight: snapshot.recommendedFlight || this.lastSmartAssistantSnapshot?.recommendedFlight,
    };
  }

  getLastSmartAssistantSnapshot() {
    return this.lastSmartAssistantSnapshot;
  }

  clearSmartAssistantSnapshot() {
    this.lastSmartAssistantSnapshot = null;
  }

  private lastFlightSearchResponseAi: any = null;

  saveFlightSearchResponseAi(responseAi: any) {
    if (!responseAi) return;
    const hasFlights = !!(
      responseAi.airItineraries?.length ||
      responseAi.itineraries?.length ||
      responseAi.data?.airItineraries?.length
    );
    if (!hasFlights) return;
    this.lastFlightSearchResponseAi = responseAi;
  }

  getSavedFlightSearchResponseAi() {
    return this.lastFlightSearchResponseAi;
  }

  getSavedFlightSearchId(): string {
    return this.lastFlightSearchResponseAi?.searchCriteria?.searchId || '';
  }

  clearSavedFlightSearchResponseAi() {
    this.lastFlightSearchResponseAi = null;
  }

  private formatDateTime(isoString: string): string {
    if (!isoString) return '';
    const date = new Date(isoString);
    if (isNaN(date.getTime())) return isoString;

    const pad = (n: number) => n.toString().padStart(2, '0');
    const yyyy = date.getFullYear();
    const mm = pad(date.getMonth() + 1);
    const dd = pad(date.getDate());

    let hours = date.getHours();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const minutes = pad(date.getMinutes());

    return `${yyyy}-${mm}-${dd} ${pad(hours)}:${minutes} ${ampm}`;
  }

  addMessage(message: any) {
    if (!message.timestamp) {
      message.timestamp = new Date();
    }
    this.messageSubject.next(message);

    if (this.conversationId) {
      const conversationId = this.conversationId;
      const role = message.sender === 'user' ? 'User' : 'Assistant';
      const content: string = message.text || '';

      const requests: Observable<any>[] = [];
      if (content.trim()) {
        requests.push(this.saveMessage(conversationId, role, content));
      }

      // Flight results are too large for a single message, so each of the first
      // flights is stored as its own message tagged "flight-result-<n>".
      if (message.itineraries && message.itineraries.length > 0) {
        message.itineraries
          .slice(0, SharedService.MAX_HISTORY_FLIGHT_RESULTS)
          .forEach((itin: any, index: number) => {
            requests.push(
              this.saveMessage(conversationId, role, this.buildFlightResultContent(itin, index + 1)),
            );
          });
      }

      // The booking confirmation is stored as one tagged message so history can
      // restore the confirmation card.
      if (message.isConfirmation && message.confirmation) {
        requests.push(
          this.saveMessage(conversationId, role, this.buildConfirmationContent(message.confirmation)),
        );
      }

      if (requests.length) {
        concat(
          ...requests.map((req) =>
            req.pipe(
              catchError((err) => {
                console.error('Error saving message in addMessage:', err);
                return of(null);
              }),
            ),
          ),
        ).subscribe();
      }
    }
  }

  static readonly FLIGHT_RESULT_TAG_PREFIX = 'flight-result-';
  static readonly MAX_HISTORY_FLIGHT_RESULTS = 5;

  /** Builds the stored content for one flight result: "flight-result-<n>\n<json>". */
  buildFlightResultContent(itinerary: any, index: number): string {
    return `${SharedService.FLIGHT_RESULT_TAG_PREFIX}${index}\n${JSON.stringify(
      this.toHistoryItinerary(itinerary),
    )}`;
  }

  static isFlightResultContent(content: string): boolean {
    return /^\s*flight-result-\d+/i.test(content || '');
  }

  /** Parses a stored "flight-result-<n>" message back into its index and itinerary. */
  static parseFlightResultContent(content: string): { index: number; itinerary: any } | null {
    if (!content) return null;
    const match = String(content).match(/^\s*flight-result-(\d+)\s*\r?\n([\s\S]*)$/i);
    if (!match) return null;
    try {
      const itinerary = JSON.parse(match[2]);
      if (!itinerary || typeof itinerary !== 'object' || !itinerary.allJourney) return null;
      return { index: Number(match[1]), itinerary };
    } catch {
      return null;
    }
  }

  static readonly BOOKING_CONFIRMATION_TAG = 'booking-confirmation';

  /** Builds the stored content for a booking confirmation: "booking-confirmation\n<json>". */
  buildConfirmationContent(confirmation: any): string {
    return `${SharedService.BOOKING_CONFIRMATION_TAG}\n${JSON.stringify(
      this.toHistoryConfirmation(confirmation),
    )}`;
  }

  static isConfirmationContent(content: string): boolean {
    return /^\s*booking-confirmation\b/i.test(content || '');
  }

  /** Parses a stored "booking-confirmation" message back into the confirmation payload. */
  static parseConfirmationContent(content: string): any | null {
    if (!content) return null;
    const match = String(content).match(/^\s*booking-confirmation\s*\r?\n([\s\S]*)$/i);
    if (!match) return null;
    try {
      const confirmation = JSON.parse(match[1]);
      if (!confirmation || typeof confirmation !== 'object' || !Array.isArray(confirmation.airItineraries)) {
        return null;
      }
      return confirmation;
    } catch {
      return null;
    }
  }

  /** Keeps only the confirmation fields the chat confirmation card renders. */
  private toHistoryConfirmation(data: any): any {
    const pickAirport = (a: any) =>
      a
        ? { airportCode: a.airportCode, airportName: a.airportName, cityName: a.cityName, cityCode: a.cityCode }
        : undefined;
    const pickAirline = (a: any) =>
      a ? { airlineCode: a.airlineCode, airlineName: a.airlineName, airlineLogo: a.airlineLogo } : undefined;

    const airItineraries = (data?.airItineraries || []).slice(0, 1).map((itin: any) => ({
      sequenceNum: itin?.sequenceNum,
      cabinClass: itin?.cabinClass,
      flightType: itin?.flightType,
      isRefundable: itin?.isRefundable,
      itinTotalFare: itin?.itinTotalFare
        ? {
            amount: itin.itinTotalFare.amount,
            fareAmount: itin.itinTotalFare.fareAmount,
            totalTaxes: itin.itinTotalFare.totalTaxes,
            currencyCode: itin.itinTotalFare.currencyCode,
          }
        : undefined,
      baggageInformation: Array.isArray(itin?.baggageInformation)
        ? itin.baggageInformation.map((b: any) => ({
            baggage: b?.baggage,
            deptCity: b?.deptCity,
            landCity: b?.landCity,
          }))
        : null,
      allJourney: {
        flights: (itin?.allJourney?.flights || []).map((flight: any) => ({
          stopsNum: flight?.stopsNum,
          elapsedTime: flight?.elapsedTime,
          flightAirline: pickAirline(flight?.flightAirline),
          flightDTO: (flight?.flightDTO || []).map((seg: any) => ({
            departureDate: seg?.departureDate,
            arrivalDate: seg?.arrivalDate,
            transitTime: seg?.transitTime,
            supplierRefID: seg?.supplierRefID,
            departureTerminalAirport: pickAirport(seg?.departureTerminalAirport),
            arrivalTerminalAirport: pickAirport(seg?.arrivalTerminalAirport),
            flightAirline: pickAirline(seg?.flightAirline),
            flightInfo: seg?.flightInfo
              ? { flightNumber: seg.flightInfo.flightNumber, cabinClass: seg.flightInfo.cabinClass }
              : undefined,
          })),
        })),
      },
    }));

    return {
      hgNumber: data?.hgNumber,
      pnr: data?.pnr,
      status: data?.status,
      bookingEmail: data?.bookingEmail,
      userCurrencyCode: data?.userCurrencyCode,
      additionalServicesAmount: data?.additionalServicesAmount ?? 0,
      additionalServicesCurrency: data?.additionalServicesCurrency,
      passengersDetails: (data?.passengersDetails || []).map((p: any) => ({
        title: p?.title,
        firstName: p?.firstName,
        lastName: p?.lastName,
        passengerType: p?.passengerType,
        passportNumber: p?.passportNumber,
        ticketNumber: p?.ticketNumber,
        phoneNumber: p?.phoneNumber,
      })),
      airItineraries,
    };
  }

  /** Keeps only the itinerary fields the flight card and stops modal render. */
  private toHistoryItinerary(itin: any): any {
    const pickAirport = (a: any) =>
      a
        ? { airportCode: a.airportCode, airportName: a.airportName, cityName: a.cityName, terminal: a.terminal }
        : undefined;
    const pickAirline = (a: any) =>
      a ? { airlineCode: a.airlineCode, airlineName: a.airlineName, airlineLogo: a.airlineLogo } : undefined;

    const flights = (itin?.allJourney?.flights || []).map((flight: any) => ({
      stopsNum: flight?.stopsNum,
      elapsedTime: flight?.elapsedTime,
      flightAirline: pickAirline(flight?.flightAirline),
      flightDTO: (flight?.flightDTO || []).map((seg: any) => ({
        departureDate: seg?.departureDate,
        arrivalDate: seg?.arrivalDate,
        departureTerminalAirport: pickAirport(seg?.departureTerminalAirport),
        arrivalTerminalAirport: pickAirport(seg?.arrivalTerminalAirport),
        flightAirline: pickAirline(seg?.flightAirline),
        operatedAirline: pickAirline(seg?.operatedAirline),
        flightInfo: seg?.flightInfo
          ? { flightNumber: seg.flightInfo.flightNumber, cabinClass: seg.flightInfo.cabinClass }
          : undefined,
        segmentDetails:
          seg?.segmentDetails?.baggage !== undefined ? { baggage: seg.segmentDetails.baggage } : undefined,
      })),
    }));

    return {
      sequenceNum: itin?.sequenceNum,
      pKey: itin?.pKey,
      pcc: itin?.pcc,
      isRefundable: itin?.isRefundable,
      cabinClass: itin?.cabinClass,
      itinTotalFare: itin?.itinTotalFare
        ? { amount: itin.itinTotalFare.amount, currencyCode: itin.itinTotalFare.currencyCode }
        : undefined,
      baggageInformation: Array.isArray(itin?.baggageInformation)
        ? itin.baggageInformation.slice(0, 1).map((b: any) => ({ baggage: b?.baggage }))
        : undefined,
      allJourney: { flights },
    };
  }

  private toggleMobileHistorySubject = new Subject<boolean>();
  toggleMobileHistory$ = this.toggleMobileHistorySubject.asObservable();

  triggerToggleMobileHistory(open?: boolean) {
    this.toggleMobileHistorySubject.next(open ?? true);
  }

  private selectQuerySubject = new Subject<any>();
  selectQuery$ = this.selectQuerySubject.asObservable();

  triggerSelectQuery(query: any) {
    this.selectQuerySubject.next(query);
  }

  createConversation(title: string): Observable<any> {
    return this.http.post('http://154.41.209.93:9091/api/conversations', { title });
  }

  saveMessage(conversationId: string, role: string, content: string): Observable<any> {
    return this.http.post(`http://154.41.209.93:9091/api/conversations/${conversationId}/messages`, {
      role,
      content
    });
  }
}
