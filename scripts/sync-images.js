const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

hexo.extend.filter.register('before_generate', () => {
  const configPath = path.join(hexo.base_dir, 'images.yml');

  if (!fs.existsSync(configPath)) return;

  const images = yaml.load(fs.readFileSync(configPath, 'utf8')) || {};
  const theme = hexo.theme.config;

  if (typeof theme !== 'object') return;

  const siteImage = images.site_image || '';

  theme.avatar = Object.assign({}, theme.avatar, {
    img: siteImage,
    effect: theme.avatar && theme.avatar.effect !== undefined
      ? theme.avatar.effect
      : true
  });

  theme.favicon = siteImage || theme.favicon;
  theme.default_top_img = images.banner || '';
  theme.index_img = images.banner || '';
  theme.archive_img = images.banner || '';
  theme.tag_img = images.banner || '';
  theme.category_img = images.banner || '';

  theme.cover = Object.assign({}, theme.cover, {
    default_cover: [images.default_post_cover || images.banner || '']
  });

  if (images.web_background) {
    theme.background = images.web_background;
  } else {
    theme.background = '';
  }
});
