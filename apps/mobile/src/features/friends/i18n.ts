import type { Locale } from "./sharedBridge.mjs";

export interface FriendsCopy {
  readonly title: string;
  readonly subtitle: string;
  readonly close: string;
  readonly sectionPending: string;
  readonly sectionAccepted: string;
  readonly sectionBlocked: string;
  readonly incomingTag: string;
  readonly outgoingTag: string;
  readonly emptyTitle: string;
  readonly emptyBody: string;
  readonly accept: string;
  readonly decline: string;
  readonly cancel: string;
  readonly block: string;
  readonly unblock: string;
  readonly remove: string;
  readonly shareLocationLabel: string;
  readonly shareLocationHintOn: string;
  readonly shareLocationHintOff: string;
  readonly onMapBadge: string;
  readonly staleBadge: string;
  readonly hiddenWhenOff: string;
}

const RO_COPY: FriendsCopy = {
  title: "Prieteni",
  subtitle: "Vezi cine e aproape pe hartă în timpul festivalului.",
  close: "Închide",
  sectionPending: "Cereri",
  sectionAccepted: "Prieteni",
  sectionBlocked: "Blocați",
  incomingTag: "Ți-a trimis cerere",
  outgoingTag: "Cerere trimisă",
  emptyTitle: "Niciun prieten încă",
  emptyBody: "Adaugă prieteni ca să-i vezi live pe harta Costinești.",
  accept: "Acceptă",
  decline: "Refuză",
  cancel: "Anulează",
  block: "Blochează",
  unblock: "Deblochează",
  remove: "Elimină",
  shareLocationLabel: "Locația mea pe hartă",
  shareLocationHintOn: "Prietenii acceptați îți văd pinul live timp de 10 minute.",
  shareLocationHintOff: "Pinul tău este ascuns. Nimeni nu îți vede locația.",
  onMapBadge: "Pe hartă",
  staleBadge: "Offline",
  hiddenWhenOff: "Activează partajarea ca să vezi prietenii pe hartă.",
};

const EN_COPY: FriendsCopy = {
  title: "Friends",
  subtitle: "See who is nearby on the map during the festival.",
  close: "Close",
  sectionPending: "Requests",
  sectionAccepted: "Friends",
  sectionBlocked: "Blocked",
  incomingTag: "Sent you a request",
  outgoingTag: "Request sent",
  emptyTitle: "No friends yet",
  emptyBody: "Add friends to see them live on the Costinesti map.",
  accept: "Accept",
  decline: "Decline",
  cancel: "Cancel",
  block: "Block",
  unblock: "Unblock",
  remove: "Remove",
  shareLocationLabel: "My location on the map",
  shareLocationHintOn: "Accepted friends see your live pin for 10 minutes.",
  shareLocationHintOff: "Your pin is hidden. Nobody can see your location.",
  onMapBadge: "On map",
  staleBadge: "Offline",
  hiddenWhenOff: "Turn on sharing to see friends on the map.",
};

const DICTIONARY: Readonly<Record<Locale, FriendsCopy>> = {
  ro: RO_COPY,
  en: EN_COPY,
};

export function getFriendsCopy(locale: Locale): FriendsCopy {
  return DICTIONARY[locale] ?? RO_COPY;
}
