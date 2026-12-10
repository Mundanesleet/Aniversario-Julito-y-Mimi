export type RsvpStatus = "pending" | "confirmed" | "declined";
export type InvitationType = "individual" | "group";

export type Guest = {
  id: string;
  name: string;
  status: RsvpStatus;
  respondedAt: string | null;
  /** Formato internacional: +573001234567 */
  phone: string | null;
  /** Se abrió WhatsApp con el mensaje (no garantiza que se haya enviado). */
  openedAt: string | null;
  /** Marcado como enviado por quien administra. */
  sentAt: string | null;
};

export type Invitation = {
  id: string;
  token: string;
  name: string;
  type: InvitationType;
  guests: Guest[];
};

export type InvitationInput = {
  type: InvitationType;
  name: string;
  /** phone: formato internacional; null = sin teléfono; undefined = no cambiarlo. */
  guests: { id?: string; name: string; phone?: string | null }[];
};

export type DeliveryEvent = {
  guestId: string;
  event: "opened" | "sent" | "pending";
  /** Datos con los que se abrió o envió ese mensaje. */
  name: string;
  phone: string | null;
  token: string;
  at: string;
};

export type Settings = {
  celebrationTitle: string;
  coupleNames: string;
  /** Cada línea se anima por separado en la página. */
  phrase: string;
  message: string;
  signature: string;
  /** AAAA-MM-DD */
  eventDate: string;
  /** HH:MM (24 horas) */
  eventTime: string;
  /** Vacío = ubicación pendiente */
  location: string;
};
