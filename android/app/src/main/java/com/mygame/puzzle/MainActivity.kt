package com.mygame.puzzle

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel

class MainActivity : ComponentActivity() {
    private var attachedVm: Match3ViewModel? = null

    private val requestNotifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            attachedVm?.onNotificationPermissionGranted()
        }
    }

    private val unknownSourcesLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) {
        val vm = attachedVm ?: return@registerForActivityResult
        vm.onReturnedFromInstallPermissionSettings { apkFile ->
            runCatching {
                startActivity(AppUpdater.buildInstallIntent(this, apkFile))
            }.onFailure {
                vm.onInstallerLaunchFailed()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val initialOpenUpdate = intent?.getBooleanExtra("open_update_modal", false) == true
        val vm = ViewModelProvider(this)[Match3ViewModel::class.java]
        attachedVm = vm

        if (initialOpenUpdate) {
            vm.openUpdateModalFromNotification()
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !AppUpdater.hasNotificationPermission(this)) {
            requestNotifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        setContent {
            val activeVm: Match3ViewModel = viewModel()
            attachedVm = activeVm
            BackHandler(enabled = activeVm.isInGame) {
                activeVm.backToHome()
            }
            MyGameRoot(
                vm = activeVm,
                onRequestInstallPermission = {
                    unknownSourcesLauncher.launch(AppUpdater.buildUnknownSourcesSettingsIntent(this))
                },
                onLaunchApkInstaller = { apkFile ->
                    runCatching {
                        startActivity(AppUpdater.buildInstallIntent(this, apkFile))
                    }.onFailure {
                        activeVm.onInstallerLaunchFailed()
                    }
                }
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra("open_update_modal", false)) {
            attachedVm?.openUpdateModalFromNotification()
        }
    }
}
