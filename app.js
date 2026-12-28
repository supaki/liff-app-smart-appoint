(function () {
  'use strict';

  var CFG = window.LIFF_APP_CONFIG || {};
  var STATE = {
    idToken: '',
    bt: '',
    relationship: 'SELF'
  };

  function el(id) { return document.getElementById(id); }

  function esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showBanner(type, text) {
    var b = el('liff-status-banner');
    b.className = 'alert ' + (type === 'ok' ? 'alert-ok' : 'alert-err');
    b.textContent = text;
    b.classList.remove('hidden');
  }

  function postGas(payload) {
    return fetch(CFG.GAS_WEBAPP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (resp) {
      return resp.json();
    }).then(function (data) {
      if (!data || data.success === false) {
        throw new Error((data && data.message) || 'เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
      }
      return data;
    });
  }

  function relationshipLabel(code) {
    var map = {
      SELF: 'ตนเอง',
      CHILD: 'บุตร / หลาน',
      PARENT: 'บิดา / มารดา',
      RELATIVE: 'ญาติ / ผู้ดูแล',
      VHV_CAREGIVER: 'อสม. ผู้ดูแล',
      LEGACY_IMPORT: 'ผูกไว้จากระบบเดิม'
    };
    return map[code] || code;
  }

  function renderProfile(profile) {
    if (profile.hospital && profile.hospital.hospitalName) {
      el('liff-hospital-name').textContent = profile.hospital.hospitalName;
    }

    var members = profile.linkedMembers || [];
    el('liff-members-section').classList.remove('hidden');
    var mList = el('liff-members-list');
    if (members.length === 0) {
      mList.innerHTML = '<div class="meta">ยังไม่มีสมาชิกที่ผูกกับบัญชี LINE นี้ กรุณาสแกน QR Code ที่ รพ.สต.</div>';
    } else {
      mList.innerHTML = members.map(function (m) {
        return '<div class="item">' +
          '<div class="item-row"><strong>' + esc(m.fullName) + '</strong><span class="badge badge-primary">' + esc(relationshipLabel(m.relationship)) + '</span></div>' +
          '<div class="item-row"><span class="meta">รับแจ้งเตือนผ่านบัญชี LINE นี้</span>' +
            '<button type="button" class="btn btn-danger-outline self-unlink-btn" data-linkid="' + esc(m.linkId) + '" data-name="' + esc(m.fullName) + '">ยกเลิกการรับแจ้งเตือน</button>' +
          '</div>' +
        '</div>';
      }).join('');

      mList.querySelectorAll('.self-unlink-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var name = btn.getAttribute('data-name');
          if (!window.confirm('ยืนยันยกเลิกการรับแจ้งเตือนสำหรับ ' + name + ' (ถอนความยินยอม PDPA)?')) return;
          btn.disabled = true;
          btn.textContent = 'กำลังยกเลิก...';
          postGas({ action: 'liffSelfUnlink', idToken: STATE.idToken, linkId: btn.getAttribute('data-linkid') })
            .then(function () {
              showBanner('ok', 'ยกเลิกการรับแจ้งเตือนเรียบร้อยแล้ว');
              return loadProfile();
            })
            .catch(function (err) {
              btn.disabled = false;
              btn.textContent = 'ยกเลิกการรับแจ้งเตือน';
              showBanner('err', err.message);
            });
        });
      });
    }

    var appts = profile.upcomingAppointments || [];
    el('liff-appts-section').classList.remove('hidden');
    var aList = el('liff-appts-list');
    if (appts.length === 0) {
      aList.innerHTML = '<div class="meta">ยังไม่มีรายการนัดหมายที่กำลังจะถึงในขณะนี้</div>';
    } else {
      aList.innerHTML = appts.map(function (a) {
        return '<div class="item">' +
          '<div class="item-row"><strong>' + esc(a.fullName) + '</strong><span class="badge badge-primary">' + esc(a.categoryNameTh) + '</span></div>' +
          '<div style="font-weight:700;color:var(--primary)">' + esc(a.appointDateLong) + (a.timeSlot ? ' เวลา ' + esc(a.timeSlot) : '') + '</div>' +
          '<div class="meta">บริการ: ' + esc(a.safeServiceLabel) + '</div>' +
          (a.prepNote ? '<div class="meta">การเตรียมตัว: ' + esc(a.prepNote) + '</div>' : '') +
        '</div>';
      }).join('');
    }
  }

  function loadProfile() {
    return postGas({ action: 'liffGetProfile', idToken: STATE.idToken }).then(renderProfile);
  }

  function initBindFlow() {
    return postGas({ action: 'liffInspectToken', bt: STATE.bt }).then(function (info) {
      if (info.hospitalName) el('liff-hospital-name').textContent = info.hospitalName;
      el('bind-person-summary').innerHTML =
        '<strong>' + esc(info.personDisplayName) + '</strong>' +
        '<div class="meta">' + esc(info.villname ? ('หมู่บ้าน: ' + info.villname) : 'ผู้รับบริการของหน่วยบริการ') + '</div>';
      el('liff-bind-section').classList.remove('hidden');

      el('bind-rel-group').querySelectorAll('[data-rel]').forEach(function (b) {
        b.addEventListener('click', function () {
          STATE.relationship = b.getAttribute('data-rel');
          el('bind-rel-group').querySelectorAll('[data-rel]').forEach(function (x) {
            x.setAttribute('aria-checked', x === b ? 'true' : 'false');
          });
        });
      });

      el('bind-consent-chk').addEventListener('change', function () {
        el('bind-submit-btn').disabled = !el('bind-consent-chk').checked;
      });

      el('bind-submit-btn').addEventListener('click', function () {
        var btn = el('bind-submit-btn');
        btn.disabled = true;
        btn.textContent = 'กำลังยืนยันกับเซิร์ฟเวอร์...';
        postGas({
          action: 'liffBindCaregiver',
          bt: STATE.bt,
          idToken: STATE.idToken,
          relationship: STATE.relationship
        }).then(function () {
          el('liff-bind-section').classList.add('hidden');
          showBanner('ok', 'ผูกบัญชี LINE เรียบร้อยแล้ว ระบบจะแจ้งเตือนนัดหมายให้อัตโนมัติ');
          return loadProfile();
        }).catch(function (err) {
          btn.disabled = false;
          btn.textContent = 'ยืนยันผูกบัญชีรับแจ้งเตือน';
          showBanner('err', err.message);
        });
      });
    });
  }

  function bootstrap() {
    var params = new URLSearchParams(window.location.search);
    STATE.bt = params.get('bt') || '';

    if (typeof liff === 'undefined') {
      el('liff-loading').classList.add('hidden');
      showBanner('err', 'ไม่สามารถโหลด LINE LIFF SDK ได้ กรุณาเปิดผ่านแอป LINE');
      return;
    }

    liff.init({ liffId: CFG.LIFF_ID }).then(function () {
      if (!liff.isLoggedIn()) {
        liff.login({ redirectUri: window.location.href });
        return;
      }
      STATE.idToken = liff.getIDToken() || '';
      if (!STATE.idToken) {
        throw new Error('ไม่พบ LINE ID Token กรุณาตั้งค่า scope openid ใน LINE Login Channel');
      }
      var tasks = [loadProfile()];
      if (STATE.bt) tasks.unshift(initBindFlow());
      return Promise.all(tasks);
    }).then(function () {
      el('liff-loading').classList.add('hidden');
    }).catch(function (err) {
      el('liff-loading').classList.add('hidden');
      showBanner('err', err && err.message ? err.message : 'ไม่สามารถเริ่มการทำงานของ LIFF ได้');
    });
  }

  bootstrap();
})();
