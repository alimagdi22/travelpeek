import { confirmationModel, IAirItinerary } from 'rp-travel-ui';

/**
 * PREVIEW ONLY.
 * Builds a confirmation payload with the same shape the confirmation API returns
 * (ConfirmationService.confirmationData) so the chat confirmation card can be seen
 * before the real trigger (SignalR / WebSocket) is wired in.
 * When a selected itinerary is passed, its flights, baggage and fare are used.
 */
export function buildPreviewConfirmation(itinerary?: IAirItinerary | null): confirmationModel {
  const airItinerary = itinerary || SAMPLE_ITINERARY;

  return {
    fareAmount: airItinerary.itinTotalFare?.fareAmount ?? 0,
    additionalServicesAmount: 0,
    additionalServicesCurrency: airItinerary.itinTotalFare?.currencyCode ?? 'AED',
    hgNumber: 'ORH2211515292',
    pnr: 'JWWTFV',
    bookingEmail: 'ali@gmail.com',
    status: 'Confirmed',
    issueTicketStatus: false,
    userSelectInsurance: false,
    promoCode: '',
    promoDiscount: 0,
    languageCode: 'en',
    userCurrencyCode: airItinerary.itinTotalFare?.currencyCode ?? 'AED',
    schedualChanges: false,
    selectedInsurance: null,
    additionalServices: [],
    airItineraries: [airItinerary],
    passengersDetails: [
      {
        title: 'Mr',
        firstName: 'Ali',
        lastName: 'Magdi',
        dateOfBirth: '1995-01-01',
        countryOfResidence: 'EG',
        nationality: 'EG',
        issuedCountry: 'EG',
        countryCode: '+971',
        phoneNumber: '97125417',
        passportNumber: '897456',
        passportExpiry: '2030-01-01',
        passengerType: 'ADT',
        ticketNumber: null,
      },
    ],
  };
}

const GULF_AIR = {
  airlineCode: 'GF',
  airlineName: 'Gulf Air B.S.C. (c)',
  airlineLogo: '',
  alternativeBusinessName: null,
  passportDetailsRequired: false,
};

const airport = (airportCode: string, airportName: string, cityName: string) => ({
  airportCode,
  airportName,
  cityName,
  cityCode: airportCode,
  countryCode: '',
  countryName: '',
  regionName: '',
  terminal: null,
  cityImage: '',
});

const CAI = airport('CAI', 'Cairo Int. Airport', 'Cairo');
const BAH = airport('BAH', 'Bahrain International Airport', 'Manama');
const DXB = airport('DXB', 'Dubai International Airport', 'Dubai');

const segment = (
  from: ReturnType<typeof airport>,
  to: ReturnType<typeof airport>,
  departureDate: string,
  arrivalDate: string,
  transitTime: string,
) => ({
  departureDate,
  arrivalDate,
  flightAirline: GULF_AIR,
  operatedAirline: GULF_AIR,
  departureTerminalAirport: from,
  arrivalTerminalAirport: to,
  transitTime,
  supplierRefID: '',
});

const SAMPLE_ITINERARY = {
  allJourney: {
    flights: [
      {
        flightAirline: GULF_AIR,
        elapsedTime: 265,
        stopsNum: 1,
        flightDTO: [
          segment(CAI, BAH, '2027-01-06T04:20:00', '2027-01-06T07:25:00', '01:20:00'),
          segment(BAH, DXB, '2027-01-06T08:45:00', '2027-01-06T12:05:00', ''),
        ],
      },
      {
        flightAirline: GULF_AIR,
        elapsedTime: 300,
        stopsNum: 1,
        flightDTO: [
          segment(DXB, BAH, '2027-01-13T23:35:00', '2027-01-13T23:50:00', '01:00:00'),
          segment(BAH, CAI, '2027-01-14T00:50:00', '2027-01-14T03:35:00', ''),
        ],
      },
    ],
  },
  baggageInformation: [
    {
      baggage: '1 Piece',
      childBaggage: null,
      infantBaggage: null,
      airlineName: 'Gulf Air B.S.C. (c)',
      deptCity: 'CAI',
      landCity: 'DXB',
      flightNum: '',
    },
  ],
  itinTotalFare: {
    amount: 1430,
    fareAmount: 450,
    promoCode: null,
    promoDiscount: 0,
    currencyCode: 'AED',
    totalTaxes: 980,
    dName: null,
    mName: null,
    dValue: null,
    mValue: null,
  },
} as unknown as IAirItinerary;
