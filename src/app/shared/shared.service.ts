import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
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
      const role = message.sender === 'user' ? 'User' : 'Assistant';
      let content = message.text || '';

      if (message.itineraries && message.itineraries.length > 0) {
        const flightLines = message.itineraries.slice(0, 5).map((itin: any, index: number) => {
          const airline = itin?.allJourney?.flights?.[0]?.flightDTO?.[0]?.flightAirline?.airlineName || 'Airline';
          const outbound = itin?.allJourney?.flights?.[0];
          const returnFlight = itin?.allJourney?.flights?.[1];
          const price = itin?.itinTotalFare?.amount ?? 0;
          const currency = itin?.itinTotalFare?.currencyCode ?? '';

          let outboundDesc = '';
          if (outbound) {
            const deptCode = outbound?.flightDTO?.[0]?.departureTerminalAirport?.airportCode || '';
            const segs = outbound?.flightDTO || [];
            const arrCode = segs.length > 0 ? (segs[segs.length - 1]?.arrivalTerminalAirport?.airportCode || '') : '';
            const deptDateStr = outbound?.flightDTO?.[0]?.departureDate || '';
            const arrDateStr = segs.length > 0 ? (segs[segs.length - 1]?.arrivalDate || '') : '';
            const deptTime = this.formatDateTime(deptDateStr);
            const arrTime = this.formatDateTime(arrDateStr);
            outboundDesc = `Outbound: ${deptCode} to ${arrCode} (${deptTime} - ${arrTime})`;
          }

          let returnDesc = '';
          if (returnFlight) {
            const deptCode = returnFlight?.flightDTO?.[0]?.departureTerminalAirport?.airportCode || '';
            const segs = returnFlight?.flightDTO || [];
            const arrCode = segs.length > 0 ? (segs[segs.length - 1]?.arrivalTerminalAirport?.airportCode || '') : '';
            const deptDateStr = returnFlight?.flightDTO?.[0]?.departureDate || '';
            const arrDateStr = segs.length > 0 ? (segs[segs.length - 1]?.arrivalDate || '') : '';
            const deptTime = this.formatDateTime(deptDateStr);
            const arrTime = this.formatDateTime(arrDateStr);
            returnDesc = `, Return: ${deptCode} to ${arrCode} (${deptTime} - ${arrTime})`;
          }

          return `${index + 1}. ${airline} - ${price} ${currency} (${outboundDesc}${returnDesc})`;
        });

        if (content) {
          content += '\n\nAvailable Flights:\n' + flightLines.join('\n');
        } else {
          content = 'Available Flights:\n' + flightLines.join('\n');
        }
      }

      this.saveMessage(this.conversationId, role, content).subscribe({
        error: (err) => console.error('Error saving message in addMessage:', err)
      });
    }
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
