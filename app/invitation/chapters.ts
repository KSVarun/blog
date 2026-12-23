export const chapters = {
  rings: [
    ["Two lives", "ವರುಣ್ & ಸುಷ್ಮಾ", "Bring the rings together"],
    ["One promise", "15 February 2027", "Turn the rings"],
    ["The engagement", "Vismay Party Hall", "Open invitation"],
  ],
  lotus: [
    ["A moonlit garden", "ವರುಣ್ ಮತ್ತು ಸುಷ್ಮಾ", "Touch the bud"],
    ["A new beginning", "15 February 2027", "Wake the water"],
    ["Noon · Vijayanagar", "Vismay Party Hall", "Read the invitation"],
  ],
  stars: [
    ["01   /   Two paths", "ವರುಣ್ × ಸುಷ್ಮಾ", "Connect the stars"],
    ["02   /   One sky", "15 · 02 · 2027", "Follow the light"],
    ["03   /   Bengaluru", "12 noon · Vismay Party Hall", "View invitation"],
  ],
  book: [
    ["Chapter I", "The invitation", "Open the book"],
    ["Chapter II", "ವರುಣ್ ಮತ್ತು ಸುಷ್ಮಾ", "Turn the page"],
    ["Chapter III", "15 February · 12 noon", "Read the card"],
  ],
};
export type Story = keyof typeof chapters;
export type Design = Story | "garden";
