export const mealCooldown = 3 * 60 * 60 * 1000;
const meals = [
  ["Idli and sambar", "Vegetable poha", "Egg or paneer sandwich", "Dosa with chutney", "Oats with fruit", "Paratha with curd", "Upma"],
  ["Dal and rice", "Vegetable pulao", "Paneer wrap", "Chana masala with roti", "Vegetable noodles", "Rajma chawal", "Mixed vegetable thali"],
  ["Vegetable soup and toast", "Khichdi with vegetables", "Pasta with vegetables", "Paneer tikka wrap", "Rice and lentils", "Roti with sabzi", "Dosa and sambar"],
  ["Fruit and curd", "Vegetable sandwich", "Roasted corn", "Poha", "Chana chaat", "Toast with cheese", "Idli and chutney"],
];
const moodOrder = ["Happy", "Sad", "Angry", "Fearful", "Surprised", "Disgusted", "Neutral"];
export function mealIdea(mood: string, date: Date) {
  const hour = date.getHours();
  const group = hour >= 6 && hour < 11 ? 0 : hour >= 11 && hour < 16 ? 1 : hour >= 18 && hour < 23 ? 2 : 3;
  const choices = meals[group];
  const index = Math.max(0, moodOrder.indexOf(mood));
  return choices[(index + date.getDate()) % choices.length];
}
export function popupDue(last: number, now: number) {
  return !Number.isFinite(last) || last <= 0 || now - last >= mealCooldown;
}
// General web entry points only. No mood, address, or order data in URLs.
export function foodProviders(region: string) {
  if (region === "IN") return [
    {name: "Swiggy", url: "https://www.swiggy.com/"},
    {name: "Zomato", url: "https://www.zomato.com/"},
  ];
  if (region === "US" || region === "CA" || region === "AU") return [{name:"Uber Eats",url:"https://www.ubereats.com/"}];
  if (region === "GB") return [{name:"Deliveroo",url:"https://deliveroo.co.uk/"}];
  return [];
}
