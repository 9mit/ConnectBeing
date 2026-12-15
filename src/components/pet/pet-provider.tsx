"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getPetStateAction,
  interactWithPetAction,
  renamePetAction,
  updatePetPreferencesAction,
} from "@/actions/pet";
import { clientAction } from "@/lib/client-action";
import type { PetCareAction, PetDTO, PetSpecies } from "@/lib/pet/pet-engine";

type PetContextValue = {
  pet: PetDTO | null;
  loading: boolean;
  busy: boolean;
  feedback: string | null;
  lastInteraction: "none" | "pet" | "feed" | "play" | "tease" | "dizzy";
  refreshPet: () => Promise<void>;
  performCare: (action: PetCareAction) => Promise<void>;
  updatePreferences: (prefs: {
    species?: PetSpecies;
    enabledOnScreen?: boolean;
  }) => Promise<void>;
  renamePet: (petName: string) => Promise<boolean>;
  hydratePet: (initial: PetDTO) => void;
  clearFeedback: () => void;
};

const PetContext = createContext<PetContextValue>({
  pet: null,
  loading: false,
  busy: false,
  feedback: null,
  lastInteraction: "none",
  refreshPet: async () => {},
  performCare: async () => {},
  updatePreferences: async () => {},
  renamePet: async () => false,
  hydratePet: () => {},
  clearFeedback: () => {},
});

export function usePet() {
  return useContext(PetContext);
}

// Module-level cache preserves pet state instantaneously across AppShell route transitions
const petCache = new Map<string, { data: PetDTO; fetchedAt: number }>();

export function PetProvider({
  coupleId,
  children,
}: {
  coupleId?: string | null;
  children: ReactNode;
}) {
  const cached = coupleId ? petCache.get(coupleId) : undefined;
  const [pet, setPet] = useState<PetDTO | null>(cached?.data ?? null);
  const [loading, setLoading] = useState(Boolean(coupleId && !cached));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lastInteraction, setLastInteraction] = useState<
    "none" | "pet" | "feed" | "play" | "tease" | "dizzy"
  >("none");

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = useCallback((message: string) => {
    setFeedback(message);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setFeedback(null), 3200);
  }, []);

  const flashInteraction = useCallback(
    (kind: "pet" | "feed" | "play" | "tease" | "dizzy") => {
      setLastInteraction(kind);
      if (interactionTimerRef.current) clearTimeout(interactionTimerRef.current);
      interactionTimerRef.current = setTimeout(
        () => setLastInteraction("none"),
        1800,
      );
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (interactionTimerRef.current) clearTimeout(interactionTimerRef.current);
    };
  }, []);

  const commitPet = useCallback(
    (next: PetDTO) => {
      setPet(next);
      if (coupleId) {
        petCache.set(coupleId, { data: next, fetchedAt: Date.now() });
      }
    },
    [coupleId],
  );

  const hydratePet = useCallback(
    (initial: PetDTO) => {
      commitPet(initial);
      setLoading(false);
    },
    [commitPet],
  );

  const refreshPet = useCallback(async () => {
    if (!coupleId) return;
    const res = await clientAction(() => getPetStateAction());
    if (res.ok) {
      commitPet(res.data);
    }
    setLoading(false);
  }, [coupleId, commitPet]);

  useEffect(() => {
    if (!coupleId) {
      setPet(null);
      setLoading(false);
      return;
    }

    const entry = petCache.get(coupleId);
    if (entry) {
      setPet(entry.data);
      setLoading(false);
      if (Date.now() - entry.fetchedAt > 20_000) {
        void refreshPet();
      }
    } else {
      void refreshPet();
    }

    const interval = setInterval(() => void refreshPet(), 120_000);
    return () => clearInterval(interval);
  }, [coupleId, refreshPet]);

  const performCare = useCallback(
    async (action: PetCareAction) => {
      if (!coupleId || busy) return;
      setBusy(true);
      try {
        if (action === "pet" || action === "feed" || action === "play" || action === "tease") {
          flashInteraction(action);
        } else if (action === "rough_toss") {
          flashInteraction("dizzy");
        }

        const res = await clientAction(() => interactWithPetAction({ action }));
        if (res.ok) {
          commitPet(res.data.pet);
          showFeedback(res.data.feedback);
        } else {
          showFeedback(res.error.message);
        }
      } finally {
        setBusy(false);
      }
    },
    [coupleId, busy, commitPet, flashInteraction, showFeedback],
  );

  const updatePreferences = useCallback(
    async (prefs: { species?: PetSpecies; enabledOnScreen?: boolean }) => {
      if (!coupleId || busy) return;
      setBusy(true);
      try {
        const res = await clientAction(() => updatePetPreferencesAction(prefs));
        if (res.ok) {
          commitPet(res.data);
          showFeedback(res.data.lastInteractionNote);
        } else {
          showFeedback(res.error.message);
        }
      } finally {
        setBusy(false);
      }
    },
    [coupleId, busy, commitPet, showFeedback],
  );

  const renamePet = useCallback(
    async (petName: string): Promise<boolean> => {
      if (!coupleId || busy) return false;
      setBusy(true);
      try {
        const res = await clientAction(() => renamePetAction({ petName }));
        if (res.ok) {
          if (pet) {
            commitPet({ ...pet, petName: res.data.petName });
          } else {
            await refreshPet();
          }
          showFeedback(`Renamed companion to ${res.data.petName}.`);
          return true;
        }
        showFeedback(res.error.message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [coupleId, busy, pet, commitPet, refreshPet, showFeedback],
  );

  return (
    <PetContext.Provider
      value={{
        pet,
        loading,
        busy,
        feedback,
        lastInteraction,
        refreshPet,
        performCare,
        updatePreferences,
        renamePet,
        hydratePet,
        clearFeedback: () => setFeedback(null),
      }}
    >
      {children}
    </PetContext.Provider>
  );
}
