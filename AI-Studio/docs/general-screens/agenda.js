// This fixture needs no sign-in or display connection.
'use strict';
const sample = JSON.parse(document.getElementById('example').textContent);
window.StudioScreenView.render(document.getElementById('sample'), sample, 'tablet');
