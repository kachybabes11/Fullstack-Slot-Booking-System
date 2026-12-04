import { create } from "zustand";

export interface BookingDraft {
  packageSlug: string;
  bookingDate: string;
  startTime: string;
  selectedHours: string;
  numberOfVideos: string;
  eventType: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  eventAddress: string;
  additionalNotes: string;
}

const emptyDraft: BookingDraft = {
  packageSlug: "",
  bookingDate: "",
  startTime: "",
  selectedHours: "",
  numberOfVideos: "0",
  eventType: "Booking",
  customerName: "",
  customerPhone: "",
  customerEmail: "",
  eventAddress: "",
  additionalNotes: "",
};

interface BookingState {
  draft: BookingDraft;
  updateDraft: (values: Partial<BookingDraft>) => void;
  clearDraft: () => void;
}

export const useBookingStore = create<BookingState>((set) => ({
  draft: { ...emptyDraft },
  updateDraft: (values) =>
    set((state) => ({ draft: { ...state.draft, ...values } })),
  clearDraft: () => set({ draft: { ...emptyDraft } }),
}));
