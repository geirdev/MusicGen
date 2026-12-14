// 탭을 바꿔도 곡과 플레이어 인스턴스는 그대로 두고, 필요한 화면만 갱신한다.
(function (root) {
  const $ = id => document.getElementById(id);

  function createWorkspace(refresh) {
    const main = $('navigation');
    const pages = [...main.children];
    const view = tab => $(tab.getAttribute('aria-controls'));
    const byHash = () => pages.find(tab => '#' + tab.id.slice(3) === location.hash) || pages[0];

    function select(tab, push = false) {
      const group = tab.parentElement;
      for (const button of group.children) {
        if (button.hidden) continue;
        const active = button === tab;
        button.setAttribute('aria-selected', active);
        button.tabIndex = active ? 0 : -1;
        view(button).hidden = !active;
      }
      if (group === main) {
        const name = tab.id.slice(3);
        document.body.dataset.view = name;
        const slot = name === 'listen' ? $('listen-slot') : $('dock');
        if ($('transport').parentElement !== slot) slot.append($('transport'));
        if (push && location.hash !== '#' + name) history.pushState(null, '', '#' + name);
        window.scrollTo(0, 0);
      }
      refresh(document.body.dataset.view);
    }

    for (const group of document.querySelectorAll('[role="tablist"]')) {
      for (const tab of group.children) {
        tab.onclick = () => select(tab, true);
        tab.onkeydown = e => {
          const tabs = [...group.children].filter(t => !t.hidden);
          const n = tabs.length, i = tabs.indexOf(tab);
          const index = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key];
          if (index == null) return;
          e.preventDefault();
          tabs[index].focus();
          select(tabs[index], true);
        };
      }
    }
    // 작은 화면에서는 스타일도 독립 탭으로 전환해 슬라이더까지 길게 스크롤할 필요가 없다.
    const compact = matchMedia('(max-width: 960px)');
    function layout() {
      const styles = $('view-styles');
      const button = $('to-styles');
      button.hidden = !compact.matches;
      if (compact.matches) {
        button.parentElement.after(styles);
        styles.setAttribute('role', 'tabpanel');
        styles.classList.remove('panel');
        select(button);
      } else {
        if (button.getAttribute('aria-selected') === 'true') {
          button.setAttribute('aria-selected', 'false');
          button.tabIndex = -1;
          select($('to-settings'));
        }
        styles.hidden = false;
        styles.removeAttribute('role');
        styles.classList.add('panel');
        $('view-arrange').querySelector('.columns').prepend(styles);
      }
    }
    layout();
    compact.addEventListener('change', layout);
    window.addEventListener('hashchange', () => select(byHash()));
    $('dock-title').onclick = () => {
      select(pages[0], true);
      $('to-listen').focus();
    };
    select(byHash());
  }

  root.JZ.createWorkspace = createWorkspace;
})(window);
