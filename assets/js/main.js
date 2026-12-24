/* 诚达通运官网 · 公共脚本：导航、显现动画、会话、云端数据层、运单查询 */
(function () {
  'use strict';

  /* ===== Supabase 云端配置（公开 publishable key，安全靠 RLS 行级策略） ===== */
  var SB_URL = 'https://szpxpydisevcemtkozsb.supabase.co';
  var SB_KEY = 'sb_publishable_b1gM1VmSpCQTt0jFjZvJhw_PqIVvJD3';
  var sbClient = null;
  try {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      sbClient = window.supabase.createClient(SB_URL, SB_KEY);
    }
  } catch (e) { sbClient = null; }
  var CLOUD = !!sbClient;
  var cloudDown = false;   // 云端一次不可达后，本次会话回退本地演示数据

  /* 云端请求超时兜底：卡住不超过 6 秒，超时即回退本地，避免按钮无响应 */
  function withTimeout (p, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('网络较慢，请稍后重试或使用本地演示账号')); }, ms || 6000);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  /* 云端不可达：标记并只提示一次，避免用户把「数据库连不上」误当成「密码错」 */
  var cloudWarned = false;
  function markCloudDown () {
    cloudDown = true;
    if (cloudWarned) return;
    cloudWarned = true;
    try {
      if (window.CDTY && window.CDTY.toast) {
        window.CDTY.toast('云端数据库暂时连不上，已切到本机演示模式（数据不会同步到后台）', 'err');
      }
    } catch (e) {}
  }

  /* 演示管理员手机号（云端模式下由 profiles 表 role=admin 指定；本地兜底用） */
  var ADMIN_PHONE = '13826569293', ADMIN_PASS = 'admin123';

  var CDTY = window.CDTY = {
    usersKey: 'cdty_users',
    sessionKey: 'cdty_session',
    ordersKey: 'cdty_orders',
    cloud: CLOUD,
    ADMIN_PHONE: ADMIN_PHONE,

    /* ----- 本地兜底账号（SDK 未加载或离线时使用） ----- */
    getUsers: function () {
      try { return JSON.parse(localStorage.getItem(this.usersKey) || '[]'); } catch (e) { return []; }
    },
    saveUsers: function (u) { localStorage.setItem(this.usersKey, JSON.stringify(u)); },
    ensureAdmin: function () {
      var u = this.getUsers();
      if (!u.some(function (x) { return x.phone === ADMIN_PHONE; })) {
        u.push({ name: '张志敏', phone: ADMIN_PHONE, pass: ADMIN_PASS, role: 'admin' });
        this.saveUsers(u);
      }
    },
    roleOf: function (u) { return u && (u.role || (u.phone === ADMIN_PHONE ? 'admin' : 'customer')); },

    /* ----- 会话缓存 ----- */
    getSession: function () {
      try { return JSON.parse(localStorage.getItem(this.sessionKey) || 'null'); } catch (e) { return null; }
    },
    setSession: function (u) { localStorage.setItem(this.sessionKey, JSON.stringify(u)); },
    clearSession: function () { localStorage.removeItem(this.sessionKey); },
    toast: function (msg, type) {
      var old = document.querySelector('.cdty-toast'); if (old) old.remove();
      var t = document.createElement('div');
      t.className = 'cdty-toast ' + (type || 'ok');
      t.textContent = msg;
      document.body.appendChild(t);
      requestAnimationFrame(function () { t.classList.add('show'); });
      setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 260); }, 1800);
    },
    currentUser: function () { return this.getSession(); },
    isLogin: function () { return !!this.getSession(); },
    isAdmin: function () { var u = this.getSession(); return !!u && u.role === 'admin'; },
    requireLogin: function (target) {
      if (this.isLogin()) return true;
      var back = target || location.pathname.split('/').pop() || 'index.html';
      location.href = 'login.html?back=' + encodeURIComponent(back);
      return false;
    },
    requireAdmin: function () {
      if (this.isAdmin()) return true;
      location.href = 'login.html?back=' + encodeURIComponent('admin.html');
      return false;
    },

    /* 手机号 → 登录邮箱（本课程演示用内部域名，不发真实邮件） */
    phoneEmail: function (phone) { return phone + '@cdty.local'; },

    /* ----- 会话引导：从云端恢复登录态 ----- */
    bootstrapSession: function () {
      var self = this;
      if (!CLOUD) return Promise.resolve();
      return withTimeout(sbClient.auth.getSession(), 6000).then(function (res) {
        var session = res && res.data && res.data.session;
        if (!session || !session.user) return;   // 无云端会话：保留本地兜底缓存
        var phone = (session.user.email || '').split('@')[0];
        return fetchProfile(session.user.id, phone).then(function (p) {
          // 取到资料才覆盖本地缓存；取不到时保留本地兜底，不写成空白“用户”
          if (p) {
            self.setSession({ uid: session.user.id, name: p.name, phone: p.phone, email: session.user.email, role: p.role });
          }
        });
      }).catch(function () {});
    },

    /* ----- 注册 ----- */
    registerAccount: function (account) {
      var self = this;
      var name = account.name, phone = account.phone, pass = account.pass;
      function localRegister () {
        var users = self.getUsers();
        if (users.some(function (x) { return x.phone === phone; })) throw new Error('该手机号已注册，请直接登录');
        users.push({ name: name, phone: phone, pass: pass, role: 'customer' });
        self.saveUsers(users);
        self.setSession({ name: name, phone: phone, role: 'customer' });
      }
      if (!CLOUD || cloudDown) { localRegister(); return Promise.resolve(); }
      var email = this.phoneEmail(phone);
      return withTimeout(sbClient.auth.signUp({ email: email, password: pass }), 6000)
        .then(function (res) {
          if (res.error) throw res.error;
          var uid = res.data.user && res.data.user.id;
          return sbClient.from('profiles').insert({ id: uid, name: name, phone: phone, role: 'customer' })
            .then(function () {
              self.setSession({ uid: uid, name: name, phone: phone, email: email, role: 'customer' });
            });
        })
        .catch(function (err) { markCloudDown(); localRegister(); throw err; });
    },

    /* ----- 登录 ----- */
    loginAccount: function (phone, pass) {
      var self = this;
      function localLogin () {
        var u = self.getUsers().find(function (x) { return x.phone === phone; });
        if (!u || u.pass !== pass) throw new Error('手机号或密码不正确');
        self.setSession({ name: u.name, phone: u.phone, role: self.roleOf(u) });
      }
      if (!CLOUD || cloudDown) { localLogin(); return Promise.resolve(); }
      var email = this.phoneEmail(phone);
      return withTimeout(sbClient.auth.signInWithPassword({ email: email, password: pass }), 6000)
        .then(function (res) {
          if (res.error) throw res.error;
          var uid = res.data.user && res.data.user.id;
          return fetchProfile(uid, phone).then(function (p) {
            if (!p) throw new Error('账号资料缺失，请联系管理员');
            self.setSession({ uid: uid, name: p.name, phone: p.phone, email: email, role: p.role });
          });
        })
        .catch(function (err) { markCloudDown(); localLogin(); throw err; });
    },

    /* ----- 退出 ----- */
    logoutAccount: function () {
      var self = this;
      var done = function () { self.clearSession(); };
      if (!CLOUD) { done(); return Promise.resolve(); }
      return sbClient.auth.signOut().then(done).catch(done);
    },

    /* ----- 订单读写 ----- */
    listOrders: function () {
      var self = this;
      if (!CLOUD || cloudDown) return Promise.resolve(this.listOrdersSync());
      return sbClient.from('orders').select('*').order('created_at', { ascending: false })
        .then(function (res) {
          if (res.error) throw res.error;
          var rows = (res.data || []).map(fromRow);
          self.saveOrders(rows);
          return rows;
        })
        .catch(function () { markCloudDown(); return self.listOrdersSync(); });
    },
    addOrder: function (o) {
      var self = this;
      function localAdd () { var l = self.listOrdersSync(); l.unshift(o); self.saveOrders(l); }
      if (!CLOUD || cloudDown) { localAdd(); return Promise.resolve(); }
      var me = this.currentUser() || {};
      var row = toRow(o, me.uid || o.uid);
      return sbClient.from('orders').insert(row).then(function (res) {
        if (res.error) throw res.error;
        localAdd();
      }).catch(function () { markCloudDown(); localAdd(); });
    },
    updateOrder: function (id, patch) {
      var self = this;
      function localUpdate () {
        var l = self.listOrdersSync();
        l.forEach(function (x) { if (x.id === id) Object.assign(x, patch); });
        self.saveOrders(l);
      }
      if (!CLOUD || cloudDown) { localUpdate(); return Promise.resolve(); }
      var rowPatch = {};
      var payPatch = false;
      if (patch.quote !== undefined) rowPatch.quote_fee = patch.quote;
      if (patch.status !== undefined) rowPatch.status = patch.status;
      if (patch.adminNote !== undefined) rowPatch.admin_note = patch.adminNote;
      if (patch.note !== undefined) rowPatch.note = patch.note;
      if (patch.payStatus !== undefined) { rowPatch.pay_status = patch.payStatus; payPatch = true; }
      if (patch.payMethod !== undefined) { rowPatch.pay_method = patch.payMethod; payPatch = true; }
      if (patch.payNo !== undefined) { rowPatch.pay_no = patch.payNo; payPatch = true; }
      if (patch.paidAt !== undefined) { rowPatch.paid_at = patch.paidAt; payPatch = true; }
      rowPatch.updated_at = new Date().toISOString();
      return sbClient.from('orders').update(rowPatch).eq('order_no', id).then(function (res) {
        if (res.error) throw res.error;
        localUpdate();
      }).catch(function (err) {
        // 支付字段尚未建表时，明确提示，不要误判成云端整体不可用
        var msg = (err && (err.message || err.details || err.hint)) || '';
        if (payPatch && /column|schema cache|pay_status|pay_method|pay_no|paid_at/i.test(msg)) {
          if (window.CDTY && CDTY.toast) CDTY.toast('数据库缺少支付字段，请先执行支付补丁 SQL', 'err');
          throw err;
        }
        markCloudDown(); localUpdate();
      });
    },

    /* 虚拟付款：云端走 pay_order 函数（客户无法篡改报价），离线走本地 */
    payOrder: function (orderId, method) {
      var self = this;
      var payNo = 'PAY' + Date.now() + Math.floor(Math.random() * 900 + 100);
      var nowStr = new Date().toLocaleString('zh-CN');
      function localPay () {
        var l = self.listOrdersSync();
        l.forEach(function (x) {
          if (x.id === orderId && x.payStatus !== '已支付') {
            x.payStatus = '已支付'; x.payMethod = method; x.payNo = payNo; x.paidAt = nowStr;
          }
        });
        self.saveOrders(l);
        return { payNo: payNo, payMethod: method, paidAt: nowStr };
      }
      if (!CLOUD || cloudDown) return Promise.resolve(localPay());
      return withTimeout(sbClient.rpc('pay_order', { p_order_no: orderId, p_method: method }), 8000)
        .then(function (res) {
          if (res.error) throw res.error;
          var d = res.data || {};
          localPay();
          return {
            payNo: d.pay_no || payNo,
            payMethod: d.method || method,
            paidAt: d.paid_at || nowStr
          };
        })
        .catch(function (err) {
          var msg = (err && (err.message || err.details)) || '';
          // 云端明确拒绝（已支付 / 未报价 / 函数不存在）时不静默转本地，避免出现假的支付成功
          if (/已支付|尚未报价|不存在|不属于|不支持|function|schema cache|does not exist/i.test(msg)) {
            throw err;
          }
          markCloudDown();
          return localPay();
        });
    },

    /* 本地缓存直读（兜底与镜像用） */
    listOrdersSync: function () {
      try { return JSON.parse(localStorage.getItem(this.ordersKey) || '[]'); } catch (e) { return []; }
    },
    saveOrders: function (o) { localStorage.setItem(this.ordersKey, JSON.stringify(o)); }
  };

  /* 按账号 id 取资料；取不到再按手机号兜底（RLS 仍只放行本人行） */
  function fetchProfile(uid, phone) {
    function byId () {
      return withTimeout(sbClient.from('profiles').select('name,phone,role').eq('id', uid).single(), 6000)
        .then(function (pr) { return pr && pr.data; });
    }
    function byPhone () {
      if (!phone) return Promise.resolve(null);
      return withTimeout(sbClient.from('profiles').select('name,phone,role').eq('phone', phone).single(), 6000)
        .then(function (pr) { return pr && pr.data; })
        .catch(function () { return null; });
    }
    return byId().then(function (p) { return p || byPhone(); }).catch(byPhone);
  }

  /* 云端行 ↔ 前端订单对象 映射 */
  function toRow(o, uid) {
    return {
      order_no: o.id,
      user_id: uid,
      name: o.name, contact: o.contact, channel: o.channel,
      cargo_type: o.category || '',
      pieces: o.pieces, weight: o.weight,
      estimate_fee: o.est, quote_fee: o.quote,
      status: o.status, note: o.note || '', admin_note: o.adminNote || ''
    };
  }
  function fromRow(r) {
    return {
      id: r.order_no,
      time: r.created_at ? new Date(r.created_at).toLocaleString('zh-CN') : '',
      uid: r.user_id, name: r.name, contact: r.contact, channel: r.channel,
      category: r.cargo_type || '',
      pieces: Number(r.pieces), weight: Number(r.weight),
      est: r.estimate_fee, quote: r.quote_fee,
      adminNote: r.admin_note || '', status: r.status, note: r.note || '',
      payStatus: r.pay_status || '未支付',
      payMethod: r.pay_method || '',
      payNo: r.pay_no || '',
      paidAt: r.paid_at ? new Date(r.paid_at).toLocaleString('zh-CN') : ''
    };
  }

  CDTY.ensureAdmin();

  /* ===== 导航高亮（按当前文件名匹配 data-page） ===== */
  var navLinks = document.querySelectorAll('[data-page]');
  var current = location.pathname.split('/').pop() || 'index.html';
  navLinks.forEach(function (a) {
    if (a.getAttribute('data-page') === current) a.classList.add('active');
  });

  var mobileMenu = document.getElementById('mobileMenu');
  var navToggle = document.getElementById('navToggle');
  var topNav = document.getElementById('topNav');
  if (navToggle) {
    navToggle.addEventListener('click', function () {
      var open = mobileMenu.classList.toggle('open');
      navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  /* 导航滚动阴影 */
  function onScroll () {
    if (window.scrollY > 8) topNav.classList.add('scrolled'); else topNav.classList.remove('scrolled');
  }
  window.addEventListener('scroll', onScroll, { passive: true });

  /* 返回顶部 */
  var toTop = document.getElementById('toTop');
  if (toTop) {
    toTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  /* ===== 登录态展示：桌面右上角 + 手机汉堡菜单都替换为“我的订单 / 退出” ===== */
  function renderAuthNav () {
    var boxes = ['navAuth', 'mAuth'].map(function (id) {
      return document.getElementById(id);
    }).filter(Boolean);
    if (!boxes.length) return;
    var u = CDTY.currentUser();
    var html;
    if (u) {
      var adminLink = u.role === 'admin' ? '<a class="btn-tel" href="admin.html" style="background:var(--orange)">后台管理</a>' : '';
      var greet = (u.name && u.name.indexOf('@') < 0) ? u.name : '用户';
      html =
        '<a class="nav-tel nav-greet" href="order.html" style="font-size:14px">你好，' + escapeHtml(greet) + '</a>' +
        adminLink +
        '<a class="btn-tel" href="order.html">我的订单</a>' +
        '<button class="btn-tel m-logout" style="background:var(--navy3)">退出</button>';
    } else {
      html =
        '<a class="btn-tel" href="login.html">登录</a>' +
        '<a class="btn-tel" href="register.html" style="background:var(--orange)">注册</a>';
    }
    boxes.forEach(function (box) { box.innerHTML = html; });
    boxes.forEach(function (box) {
      box.querySelectorAll('.m-logout').forEach(function (b) {
        b.addEventListener('click', function () {
          CDTY.logoutAccount().then(function () { location.href = 'index.html'; });
        });
      });
    });
  }
  function escapeHtml (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  renderAuthNav();

  /* ===== 滚动显现动画 ===== */
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var io = null;
  function observeReveals () {
    if (reduced) { document.querySelectorAll('.reveal').forEach(function (el) { el.classList.add('in'); }); return; }
    var els = document.querySelectorAll('.reveal:not(.in)');
    if (io) io.disconnect();
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: .12, rootMargin: '0px 0px -40px 0px' });
    els.forEach(function (el) { io.observe(el); });
  }
  observeReveals();

  /* 兜底：1.2s 后仍未进入视口的显现元素直接显示，避免静态预览空白 */
  setTimeout(function () {
    document.querySelectorAll('.reveal:not(.in)').forEach(function (el) { el.classList.add('in'); });
  }, 1200);

  /* 先绑定页面交互（登录/下单等事件），再异步恢复云端登录态并刷新导航；
     云端卡住也不会导致按钮无响应 */
  if (typeof window.__pageInit === 'function') { window.__pageInit(); }
  CDTY.bootstrapSession().then(renderAuthNav);

  /* ===== 运单查询（真实接口） ===== */
  var trackBtn = document.getElementById('trackBtn');
  if (trackBtn) {
    var trackResult = document.getElementById('trackResult');
    var statusMap = {
      '-1': { text: '单号不存在', cls: 'error' },
      '1': { text: '已入仓', cls: '' }, '2': { text: '已入仓', cls: '' },
      '3': { text: '已上网', cls: 'transit' }, '4': { text: '已揽收', cls: 'transit' },
      '5': { text: '运输中', cls: 'transit' }, '6': { text: '已签收', cls: '' },
      '10': { text: '已退件', cls: 'error' }
    };
    function renderItem (item) {
      var st = statusMap[item.returnStatus] || { text: '运输中', cls: 'transit' };
      var showNo = item.waybillCode || item.preBillCode || '';
      var html = '<h4>运单：' + showNo + ' <span class="status-tag ' + st.cls + '">' + st.text + '</span></h4>';
      if (item.details && item.details.length) {
        var list = item.details.slice().sort(function (a, b) {
          return new Date(b.createTime).getTime() - new Date(a.createTime).getTime();
        });
        html += '<div class="track-timeline">';
        for (var i = 0; i < list.length; i++) {
          var d = list[i];
          var loc = d.location ? ' · ' + d.location : '';
          html += '<div class="track-item' + (i === 0 ? ' latest' : '') + '">';
          html += '<div class="t-time">' + (d.createTime || '') + '</div>';
          html += '<div class="t-text">' + (d.description || d.context || d.remark || '轨迹更新') + loc + '</div>';
        }
        html += '</div>';
      } else {
        html += '<div class="track-empty">轨迹详情更新中…</div>';
      }
      return html;
    }
    function doTrack () {
      var raw = document.getElementById('trackNo').value.trim();
      var codes = raw.split(/[\s,，、;；]+/).map(function (s) { return s.trim(); }).filter(function (s) { return s; });
      var seen = {};
      codes = codes.filter(function (c) { if (seen[c]) return false; seen[c] = true; return true; });
      if (!codes.length) { trackResult.style.display = 'block'; trackResult.innerHTML = '<div class="track-empty">请输入运单号，每行一个</div>'; return; }
      if (codes.length > 20) { trackResult.style.display = 'block'; trackResult.innerHTML = '<div class="track-empty">最多一次查询 20 个单号</div>'; return; }
      trackResult.style.display = 'block';
      trackResult.innerHTML = '<div class="track-empty">正在查询 ' + codes.length + ' 个运单，请稍候…</div>';
      fetch('https://business.logistic.mobi/api/WayBillTrackInfo/GetTracksNoAuthAsync?branchId=725', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(codes)
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res.data || !res.data.length) { trackResult.innerHTML = '<div class="track-empty">未查询到任何运单信息</div>'; return; }
          var found = {}, html = '';
          res.data.forEach(function (item) {
            if (item.returnStatus === -1 || item.returnStatus === undefined) return;
            found[item.waybillCode || item.preBillCode] = true;
            html += '<div class="track-result-item">' + renderItem(item) + '</div>';
          });
          var missing = codes.filter(function (c) { return !found[c]; });
          if (missing) html += '<div class="track-empty">未找到：' + missing.join('、') + '</div>';
          trackResult.innerHTML = html || '<div class="track-empty">查询到的运单暂无轨迹信息</div>';
        })
        .catch(function () {
          trackResult.innerHTML = '<div class="track-empty">查询失败，请稍后重试或致电 13826569293</div>';
        });
    }
    trackBtn.addEventListener('click', doTrack);
    document.getElementById('trackNo').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doTrack(); }
    });
  }
})();
