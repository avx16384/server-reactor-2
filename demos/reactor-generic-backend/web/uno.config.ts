import { defineConfig, presetUno, presetAttributify, presetIcons } from 'unocss';

export default defineConfig({
  presets: [
    presetUno(),
    presetAttributify(),
    presetIcons({
      scale: 1.2,
      warn: true,
    }),
  ],
  shortcuts: {
    'btn': 'px-4 py-2 rounded-md cursor-pointer inline-flex items-center justify-center transition-colors duration-200',
    'btn-primary': 'btn bg-blue-600 text-white hover:bg-blue-700',
    'btn-danger': 'btn bg-red-600 text-white hover:bg-red-700',
    'btn-secondary': 'btn bg-gray-200 text-gray-800 hover:bg-gray-300',
    'input-base': 'w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent',
    'card': 'bg-white rounded-lg shadow-md p-6',
    'page-title': 'text-2xl font-bold text-gray-800 mb-6',
  },
});
