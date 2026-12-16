const formatNumber = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 6
});

document.querySelectorAll('form[data-calculation]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const result = form.querySelector('.result');
    let answer;
    let message;

    if (form.dataset.calculation === 'of') {
      answer = Number(data.get('percent')) / 100 * Number(data.get('value'));
      message = `${data.get('percent')}% of ${data.get('value')} is ${formatNumber.format(answer)}.`;
    } else if (form.dataset.calculation === 'ratio') {
      const whole = Number(data.get('whole'));
      if (whole === 0) {
        result.textContent = 'Y must not be zero.';
        result.classList.add('error');
        return;
      }
      answer = Number(data.get('part')) / whole * 100;
      message = `${data.get('part')} is ${formatNumber.format(answer)}% of ${data.get('whole')}.`;
    } else {
      const value = Number(data.get('value'));
      const percent = Number(data.get('percent'));
      const change = data.get('operation') === 'increase' ? percent : -percent;
      answer = value * (1 + change / 100);
      message = `${data.get('operation') === 'increase' ? 'Increased' : 'Decreased'} value: ${formatNumber.format(answer)}.`;
    }

    if (!Number.isFinite(answer)) {
      result.textContent = 'The result is outside the supported number range.';
      result.classList.add('error');
      return;
    }

    result.textContent = message;
    result.classList.remove('error');
  });
});
