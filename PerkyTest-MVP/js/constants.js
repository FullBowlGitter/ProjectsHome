export const DT = ["Work day", "Weekend", "Holiday", "Day off"];
export const DS = { "Work day": "w", "Weekend": "e", "Holiday": "h", "Day off": "o" };
export const PRIO_LIST = ["Essential", "Important", "Optional", "Misc"];
export const PRIO_INFO = {
  Essential: { ord: 0, col: "var(--p-ess)", hex: "#dc2626", desc: "Non-negotiable tasks. If these don’t get done, something breaks or a major goal fails." },
  Important: { ord: 1, col: "var(--p-imp)", hex: "#d97706", desc: "High-value tasks that move your goals forward, but won’t cause an immediate crisis if delayed by a day or two." },
  Optional: { ord: 2, col: "var(--p-opt)", hex: "#2563eb", desc: "“Nice-to-have” tasks or improvements that add polish, comfort, or extra value once the core work is finished." },
  Misc: { ord: 3, col: "var(--p-msc)", hex: "#6b7280", desc: "Low-stakes errands, random ideas, or admin tasks that have no real impact on your main goals." },
};
export const normPrio = priority => typeof priority === "string" && Object.hasOwn(PRIO_INFO, priority) ? priority : priority === "High" ? "Essential" : priority === "Low" ? "Optional" : "Important";
export const PROJ_COLS = [["#5b4bdb", "Indigo"], ["#ec4899", "Rose"], ["#f97316", "Orange"], ["#eab308", "Gold"], ["#22c55e", "Emerald"], ["#14b8a6", "Teal"], ["#3b82f6", "Blue"], ["#8b5cf6", "Violet"], ["#64748b", "Slate"]];
export const GRP_KINDS = ["Sports team", "Family group", "Friendship group", "Colleagues", "Household", "Club / Community", "Other"];
export const EK = { Event: ["📌", "#4f7cff", 7], Meeting: ["👥", "#8b5cf6", 3], Appointment: ["🩺", "#14b8a6", 7], Social: ["🎉", "#ec4899", 7], Travel: ["✈️", "#f97316", 14], Vacation: ["🏖️", "#22c55e", 14], "Day off": ["🛋️", "#64748b", 7], Holiday: ["🌟", "#ef4444", 14], Birthday: ["🎂", "#eab308", 14] };
export const eventKind = kind => Object.hasOwn(EK, kind) ? EK[kind] : EK.Event;
export const ICONS = [["", "Default for the type"], ...["🎂 Cake", "🍽️ Meal", "☕ Coffee", "🎉 Party", "👥 People", "💼 Work", "🩺 Health", "🏃 Run", "🏋️ Gym", "🎬 Film", "🎵 Music", "🛒 Shopping", "🚗 Drive", "✈️ Flight", "🏖️ Beach", "🏠 Home", "📞 Call", "🎓 Study", "🐾 Pets", "🔧 Fix", "❤️ Date", "🌟 Star", "📌 Pin"].map(x => [x.split(" ")[0], x])];
export const LEADS = [["", "Default for the type"], ["0", "Don’t show"], ["1", "1 day before"], ["3", "3 days before"], ["7", "1 week before"], ["14", "2 weeks before"], ["30", "1 month before"]];
export const GR = ["Morning", "Afternoon", "Evening", "Anytime"];
