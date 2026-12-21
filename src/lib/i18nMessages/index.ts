/** Zentrale UI-Texte: Barrel ueber die Domain-Dateien in diesem Ordner. */
import { authMessages } from "./auth";
import { commonMessages } from "./common";
import { navMessages } from "./nav";
import { appMessages } from "./app";
import { homeMessages } from "./home";
import { workMessages } from "./work";
import { nutMessages } from "./nut";
import { workoutMessages } from "./workout";
import { dashMessages } from "./dash";
import { onbMessages } from "./onb";
import { profileMessages } from "./profile";
import { statsMessages } from "./stats";
import { tplMessages } from "./tpl";
import { sessionMessages } from "./session";
import { coachMessages } from "./coach";
import { exerciseMessages } from "./exercise";
import { progressiveMessages } from "./progressive";
import { fatigueMessages } from "./fatigue";
import { cardioMessages } from "./cardio";
import { socialMessages } from "./social";
import { adminMessages } from "./admin";

export const MESSAGES: Record<string, { de: string; en: string }> = {
  ...authMessages,
  ...commonMessages,
  ...navMessages,
  ...appMessages,
  ...homeMessages,
  ...workMessages,
  ...nutMessages,
  ...workoutMessages,
  ...dashMessages,
  ...onbMessages,
  ...profileMessages,
  ...statsMessages,
  ...tplMessages,
  ...sessionMessages,
  ...coachMessages,
  ...exerciseMessages,
  ...progressiveMessages,
  ...fatigueMessages,
  ...cardioMessages,
  ...socialMessages,
  ...adminMessages,
};
