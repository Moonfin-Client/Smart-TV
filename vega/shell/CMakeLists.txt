cmake_minimum_required(VERSION 3.25)
project(MoonfinPlayer LANGUAGES CXX)

# build.mjs copies the engine here when it's given one. Without it there's nothing
# to build, and the app plays with the web view's player.
set(ENGINE "${CMAKE_CURRENT_SOURCE_DIR}/engine")
if(NOT EXISTS "${ENGINE}")
  return()
endif()

find_package(Apmf REQUIRED)
find_package(Kepler REQUIRED)
kepler_add_idl_import_library(player-idl
  PACKAGES
  com.amazon.kepler.audio
  com.amazon.kepler.buffer
  com.amazon.kepler.buffer_queue
  com.amazon.kepler.graphics
  com.amazon.kepler.media_descriptor
  com.amazon.kepler.media_transform
  com.amazon.kepler.uitoolkit.graphics
  com.amazon.kepler.uitoolkit.react
  com.amazon.kepler.uitoolkit.view
)

add_library(prismatic SHARED IMPORTED)
set_target_properties(prismatic PROPERTIES
  IMPORTED_LOCATION "${ENGINE}/libprismatic_ffi.so"
  IMPORTED_NO_SONAME ON)

kepler_add_library(player SHARED native/player.cpp "${ENGINE}/prismatic_vega.cpp")
target_include_directories(player PRIVATE "${ENGINE}")
target_link_libraries(player PRIVATE player-idl prismatic)
# The system opens the component through a link one folder below the libraries.
set_target_properties(player PROPERTIES
  PREFIX "" OUTPUT_NAME "org.moonfin.player"
  INSTALL_RPATH "$ORIGIN:$ORIGIN/.." BUILD_WITH_INSTALL_RPATH ON)
kepler_install_components(player IN_PROCESS "/org.moonfin.player")
file(GLOB LIBRARIES "${ENGINE}/*.so")
install(FILES ${LIBRARIES} DESTINATION lib)
