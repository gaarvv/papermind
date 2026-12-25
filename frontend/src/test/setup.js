import '@testing-library/jest-dom/vitest'

// Browser features jsdom does not have.
window.matchMedia = () => ({ matches: false })
Element.prototype.scrollIntoView = () => {}
Element.prototype.scrollTo = () => {}
URL.createObjectURL = () => 'blob:page'
