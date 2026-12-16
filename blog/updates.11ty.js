import { layout, updatesSection } from './views.mjs';

export default class {
  data() {
    return {
      pagination: { data: 'featureArchivePages', size: 1, alias: 'archivePage' },
      permalink: ({ archivePage }) => `${archivePage.url.slice(1)}index.html`,
    };
  }

  render({ blog, production, archivePage }) {
    const title = `신규 기능 업데이트 아카이브${archivePage.number > 1 ? ` · ${archivePage.number}페이지` : ''}`;
    return layout({ blog, production, title, url: archivePage.url },
      updatesSection(archivePage, undefined, { archive: true, base: blog.baseurl }));
  }
}