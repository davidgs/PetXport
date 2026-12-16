/** True inside the iPhone and Android apps, which load this site in their own window and mark the user agent. */
export const inApp = /\bPetXportApp\b/.test(navigator.userAgent);
