window.FALLBACK_MENU = [
  {
    id: "burger",
    title: "Burger",
    icon: "fa-burger",
    type: "square",
    img: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1000&q=75",
    items: [
      { id: "b1", name: "Zinger Burger", price: 300, ing: { chicken: 1, bun: 1 } }
    ]
  }
];

window.DEFAULT_STOCK = [
  { key: "chicken", name: "Chicken", qty: 40, unit: "portions", min: 10 },
  { key: "dough", name: "Pizza Dough", qty: 30, unit: "pcs", min: 8 },
  { key: "cheese", name: "Mozzarella Cheese", qty: 35, unit: "portions", min: 10 },
  { key: "bun", name: "Burger Buns", qty: 40, unit: "pcs", min: 10 },
  { key: "pita", name: "Shawarma Bread", qty: 40, unit: "pcs", min: 10 },
  { key: "fries", name: "Potato Fries", qty: 30, unit: "packs", min: 8 },
  { key: "drink", name: "Cold Drinks", qty: 50, unit: "bottles", min: 12 }
];
