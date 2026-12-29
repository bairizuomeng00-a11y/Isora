// Exercise the actual menu and the selected native action without a blocking OS menu.
module.exports = async function selectMenuItem(click, label = '管理扩展…') {
  const { Menu } = require('electron'),
    original = Menu.prototype.popup;
  let labels = [];
  Menu.prototype.popup = function (options) {
    if (!(options.x > 0 && options.y > 0)) throw Error('Menu must be anchored to its button');
    labels = this.items.map((item) => item.label);
    const item = this.items.find((item) => item.label === label);
    if (!item?.enabled) throw Error('Menu action unavailable');
    item.click();
  };
  try {
    await click('[title="扩展"]');
  } finally {
    Menu.prototype.popup = original;
  }
  if (!labels.length) throw Error('No extension menu');
  return labels;
};
