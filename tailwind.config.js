// tailwind.config.js
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    // Tell Tailwind to scan these for class names:
    "./index.html",
    "./main.js"
  ],
  theme: {
    extend: {}, // For any future customizations
  },
  plugins: [],  // Add Tailwind plugins here if needed
}
